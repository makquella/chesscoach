// Автообновление ChessCoach.exe через публичный API релизов GitHub (без токенов и секретов).
// Компилируется csc.exe (.NET Framework 4.6.2, C# 5).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class UpdateState
{
    public string mode = "auto";
    public string lastCheckUtc = "";
    public string prevVersion = "";
    public string stagedVersion = "";
    public string skippedVersion = "";
    public string bootVersion = "";
    public int bootFails = 0;
    public bool bootConfirmed = false;
}

class ReleaseInfo
{
    public string TagName;
    public string HtmlUrl;
    public string DownloadUrl;
    public long Size;
    public string Sha256Hex;
}

enum BootCheckResult
{
    Continue,
    OfferRollback
}

class BootCheckInfo
{
    public BootCheckResult Result;
    public string CurrentVersion;
    public string PrevVersion;
}

class Updater
{
    public const string LatestApiUrl = "https://api.github.com/repos/makquella/chesscoach/releases/latest";
    public const string AllowedDownloadPrefix = "https://github.com/makquella/chesscoach/releases/download/";
    public const string AllowedReleasePagePrefix = "https://github.com/makquella/chesscoach/releases/";
    public const string DefaultReleasePage = "https://github.com/makquella/chesscoach/releases/latest";
    public const string AssetName = "ChessCoach.exe";
    public const long MaxAssetSize = 1024L * 1024 * 1024;
    public static readonly TimeSpan CheckInterval = TimeSpan.FromHours(6);

    static readonly Regex VersionRegex = new Regex("^v?(\\d+)\\.(\\d+)\\.(\\d+)\\z", RegexOptions.Compiled);
    static readonly Regex Hex64Regex = new Regex("^[0-9a-fA-F]{64}\\z", RegexOptions.Compiled);

    static Updater()
    {
        try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; }
        catch { }
    }

    readonly string dataDir;
    readonly string exePath;
    readonly string exeDir;
    readonly string currentVersion;
    readonly string apiUrl;
    readonly HttpMessageHandler customHandler;
    readonly object sync = new object();

    UpdateState state;
    string status = "idle";
    string latest = "";
    int progress = 0;
    string error = "";
    string releaseUrl = DefaultReleasePage;
    bool busy = false;
    bool manualFlow = false;
    bool writable = false;
    bool canRollback = false;
    ReleaseInfo pendingRelease = null;

    public event Action OnStatusChanged;

    public Updater(string dataDir, string exePath)
        : this(dataDir, exePath, GetCurrentVersion(), LatestApiUrl, null)
    {
    }

    internal Updater(string dataDir, string exePath, string currentVersion, string apiUrl, HttpMessageHandler customHandler)
    {
        this.dataDir = dataDir;
        this.exePath = exePath;
        this.exeDir = Path.GetDirectoryName(exePath) ?? "";
        this.currentVersion = string.IsNullOrEmpty(currentVersion) ? "dev" : currentVersion.Trim();
        this.apiUrl = string.IsNullOrEmpty(apiUrl) ? LatestApiUrl : apiUrl;
        this.customHandler = customHandler;
        this.state = LoadState(dataDir);
        this.writable = CanWriteDirectory(this.exeDir);
        this.canRollback = File.Exists(exePath + ".old");
        if (!string.IsNullOrEmpty(this.state.stagedVersion))
        {
            this.status = "ready";
            this.latest = this.state.stagedVersion;
            this.progress = 100;
        }
        else if (this.currentVersion == "dev")
        {
            this.status = "dev";
        }
    }

    public static string GetCurrentVersion()
    {
        try
        {
            object[] attrs = Assembly.GetExecutingAssembly().GetCustomAttributes(typeof(AssemblyInformationalVersionAttribute), false);
            if (attrs != null && attrs.Length > 0)
            {
                string v = ((AssemblyInformationalVersionAttribute)attrs[0]).InformationalVersion;
                if (!string.IsNullOrWhiteSpace(v)) return v.Trim();
            }
        }
        catch { }
        return "dev";
    }

    public static string NormalizeMode(string mode)
    {
        if (mode == "ask" || mode == "off" || mode == "auto") return mode;
        return "auto";
    }

    public static bool TryParseVersion(string tag, out int major, out int minor, out int patch)
    {
        major = 0; minor = 0; patch = 0;
        if (string.IsNullOrWhiteSpace(tag)) return false;
        Match m = VersionRegex.Match(tag.Trim());
        if (!m.Success) return false;
        return int.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out major)
            && int.TryParse(m.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out minor)
            && int.TryParse(m.Groups[3].Value, NumberStyles.None, CultureInfo.InvariantCulture, out patch);
    }

    public static bool IsNewerVersion(string current, string candidate)
    {
        int cmaj, cmin, cpat, nmaj, nmin, npat;
        if (!TryParseVersion(current, out cmaj, out cmin, out cpat)) return false;
        if (!TryParseVersion(candidate, out nmaj, out nmin, out npat)) return false;
        if (nmaj != cmaj) return nmaj > cmaj;
        if (nmin != cmin) return nmin > cmin;
        return npat > cpat;
    }

    public static ReleaseInfo ParseReleaseJson(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) throw new InvalidDataException(Lang.T("Пустой ответ от GitHub API.", "Empty response from the GitHub API.", "Порожня відповідь від GitHub API."));
        var ser = new JavaScriptSerializer();
        var root = ser.DeserializeObject(json) as Dictionary<string, object>;
        if (root == null) throw new InvalidDataException(Lang.T("Некорректный JSON от GitHub API.", "Invalid JSON from the GitHub API.", "Некоректний JSON від GitHub API."));

        if (GetBool(root, "draft") || GetBool(root, "prerelease"))
            throw new InvalidDataException(Lang.T("Последний релиз помечен как черновик или prerelease.", "The latest release is marked as a draft or prerelease.", "Останній реліз позначено як чернетку або prerelease."));

        string tag = GetString(root, "tag_name");
        int maj, min, pat;
        if (!TryParseVersion(tag, out maj, out min, out pat))
            throw new InvalidDataException(Lang.T("Неверный формат версии релиза: ", "Invalid release version format: ", "Неправильний формат версії релізу: ") + tag);

        string htmlUrl = GetString(root, "html_url");
        if (!IsAllowedReleasePageUrl(htmlUrl)) htmlUrl = DefaultReleasePage;

        object assetsObj;
        if (!root.TryGetValue("assets", out assetsObj))
            throw new InvalidDataException(Lang.T("В релизе нет списка файлов.", "The release has no file list.", "У релізі немає списку файлів."));

        object[] assets = assetsObj as object[];
        if (assets == null)
        {
            var list = assetsObj as System.Collections.ArrayList;
            if (list != null) assets = list.ToArray();
        }
        if (assets == null) throw new InvalidDataException(Lang.T("В релизе нет файлов.", "The release has no files.", "У релізі немає файлів."));

        Dictionary<string, object> exeAsset = null;
        for (int i = 0; i < assets.Length; i++)
        {
            var a = assets[i] as Dictionary<string, object>;
            if (a != null && string.Equals(GetString(a, "name"), AssetName, StringComparison.Ordinal))
            {
                exeAsset = a;
                break;
            }
        }
        if (exeAsset == null) throw new InvalidDataException(Lang.T("В релизе не найден ", "The release has no ", "У релізі не знайдено ") + AssetName + ".");

        string dlUrl = GetString(exeAsset, "browser_download_url");
        if (!IsAllowedDownloadUrl(dlUrl))
            throw new InvalidDataException(Lang.T("Недопустимый адрес скачивания релиза.", "Invalid release download URL.", "Неприпустима адреса завантаження релізу."));

        long size = GetInt64(exeAsset, "size");
        if (size <= 0 || size > MaxAssetSize)
            throw new InvalidDataException(Lang.T("Недопустимый размер файла релиза.", "Invalid release file size.", "Неприпустимий розмір файлу релізу."));

        string digest = GetString(exeAsset, "digest");
        if (string.IsNullOrEmpty(digest) || !digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException(Lang.T("В релизе отсутствует контрольная сумма SHA-256.", "The release has no SHA-256 checksum.", "У релізі немає контрольної суми SHA-256."));

        string shaHex = digest.Substring(7).Trim().ToLowerInvariant();
        if (!Hex64Regex.IsMatch(shaHex))
            throw new InvalidDataException(Lang.T("Некорректная контрольная сумма SHA-256 в релизе.", "Invalid SHA-256 checksum in the release.", "Некоректна контрольна сума SHA-256 у релізі."));

        return new ReleaseInfo
        {
            TagName = tag.Trim(),
            HtmlUrl = htmlUrl,
            DownloadUrl = dlUrl,
            Size = size,
            Sha256Hex = shaHex
        };
    }

    public static bool IsAllowedDownloadUrl(string url)
    {
        if (string.IsNullOrEmpty(url)) return false;
        if (!url.StartsWith(AllowedDownloadPrefix, StringComparison.OrdinalIgnoreCase)) return false;
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri)) return false;
        return uri.Scheme == Uri.UriSchemeHttps && string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase);
    }

    public static bool IsAllowedReleasePageUrl(string url)
    {
        if (string.IsNullOrEmpty(url)) return false;
        if (!url.StartsWith(AllowedReleasePagePrefix, StringComparison.OrdinalIgnoreCase)) return false;
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri)) return false;
        return uri.Scheme == Uri.UriSchemeHttps && string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase);
    }

    static string GetString(Dictionary<string, object> d, string key)
    {
        object v;
        if (d.TryGetValue(key, out v) && v != null) return Convert.ToString(v, CultureInfo.InvariantCulture);
        return "";
    }

    static bool GetBool(Dictionary<string, object> d, string key)
    {
        object v;
        if (!d.TryGetValue(key, out v) || v == null) return false;
        if (v is bool) return (bool)v;
        bool b;
        return bool.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), out b) && b;
    }

    static long GetInt64(Dictionary<string, object> d, string key)
    {
        object v;
        if (!d.TryGetValue(key, out v) || v == null) return 0;
        try { return Convert.ToInt64(v, CultureInfo.InvariantCulture); }
        catch { return 0; }
    }

    public static bool CanWriteDirectory(string dir)
    {
        if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return false;
        string testPath = Path.Combine(dir, ".cc-write-test-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var fs = new FileStream(testPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                fs.WriteByte(1);
                fs.Flush();
            }
            return true;
        }
        catch
        {
            return false;
        }
        finally
        {
            try { if (File.Exists(testPath)) File.Delete(testPath); } catch { }
        }
    }

    public static string StatePath(string dataDir)
    {
        return Path.Combine(dataDir, "update.json");
    }

    public static UpdateState LoadState(string dataDir)
    {
        var st = new UpdateState();
        string path = StatePath(dataDir);
        if (!File.Exists(path)) return st;
        try
        {
            string json = File.ReadAllText(path, Encoding.UTF8);
            var ser = new JavaScriptSerializer();
            var d = ser.DeserializeObject(json) as Dictionary<string, object>;
            if (d == null) return st;
            st.mode = NormalizeMode(GetString(d, "mode"));
            st.lastCheckUtc = GetString(d, "lastCheckUtc");
            st.prevVersion = GetString(d, "prevVersion");
            st.stagedVersion = GetString(d, "stagedVersion");
            st.skippedVersion = GetString(d, "skippedVersion");
            st.bootVersion = GetString(d, "bootVersion");
            st.bootFails = (int)Math.Max(0, GetInt64(d, "bootFails"));
            st.bootConfirmed = GetBool(d, "bootConfirmed");
        }
        catch
        {
            return new UpdateState();
        }
        return st;
    }

    public static void SaveState(string dataDir, UpdateState st)
    {
        Directory.CreateDirectory(dataDir);
        var d = new Dictionary<string, object>();
        d["mode"] = NormalizeMode(st.mode);
        d["lastCheckUtc"] = st.lastCheckUtc ?? "";
        d["prevVersion"] = st.prevVersion ?? "";
        d["stagedVersion"] = st.stagedVersion ?? "";
        d["skippedVersion"] = st.skippedVersion ?? "";
        d["bootVersion"] = st.bootVersion ?? "";
        d["bootFails"] = st.bootFails;
        d["bootConfirmed"] = st.bootConfirmed;
        string json = new JavaScriptSerializer().Serialize(d);
        string path = StatePath(dataDir);
        string tmp = path + ".tmp";
        File.WriteAllText(tmp, json, new UTF8Encoding(false));
        if (File.Exists(path)) File.Replace(tmp, path, null);
        else File.Move(tmp, path);
    }

    public static BootCheckInfo PrepareBoot(string dataDir, string exePath, string currentVersion)
    {
        TryDelete(exePath + ".new");
        TryDelete(exePath + ".discard");
        TryDelete(exePath + ".old.tmp");

        var info = new BootCheckInfo
        {
            Result = BootCheckResult.Continue,
            CurrentVersion = currentVersion,
            PrevVersion = ""
        };

        UpdateState st = LoadState(dataDir);
        info.PrevVersion = st.prevVersion;

        if (!string.IsNullOrEmpty(currentVersion) && currentVersion != "dev" && File.Exists(exePath + ".old"))
        {
            if (st.bootVersion == currentVersion && !st.bootConfirmed && st.bootFails >= 3)
            {
                info.Result = BootCheckResult.OfferRollback;
                return info;
            }
            if (st.bootVersion != currentVersion)
            {
                st.bootVersion = currentVersion;
                st.bootFails = 0;
                st.bootConfirmed = false;
            }
            if (!st.bootConfirmed)
            {
                st.bootFails++;
                try { SaveState(dataDir, st); } catch { }
            }
        }
        return info;
    }

    public static void ResetBootFailsAfterDecline(string dataDir, string currentVersion)
    {
        try
        {
            UpdateState st = LoadState(dataDir);
            st.bootVersion = currentVersion;
            st.bootFails = 1;
            st.bootConfirmed = false;
            SaveState(dataDir, st);
        }
        catch { }
    }

    static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); }
        catch { }
    }

    public static void SwapExecutable(string exePath, string newPath)
    {
        string oldPath = exePath + ".old";
        string oldBackup = exePath + ".old.tmp";
        TryDelete(oldBackup);
        bool movedOld = false;
        if (File.Exists(oldPath))
        {
            File.Move(oldPath, oldBackup);
            movedOld = true;
        }
        try
        {
            File.Move(exePath, oldPath);
        }
        catch
        {
            if (movedOld && !File.Exists(oldPath) && File.Exists(oldBackup))
                try { File.Move(oldBackup, oldPath); } catch { }
            throw;
        }
        try
        {
            File.Move(newPath, exePath);
        }
        catch
        {
            try { if (File.Exists(oldPath) && !File.Exists(exePath)) File.Move(oldPath, exePath); } catch { }
            if (movedOld && !File.Exists(oldPath) && File.Exists(oldBackup))
                try { File.Move(oldBackup, oldPath); } catch { }
            throw;
        }
        if (movedOld) TryDelete(oldBackup);
    }

    public static bool RollbackExecutable(string exePath, out string error)
    {
        error = "";
        string oldPath = exePath + ".old";
        if (!File.Exists(oldPath))
        {
            error = Lang.T("Предыдущая версия не найдена.", "The previous version was not found.", "Попередню версію не знайдено.");
            return false;
        }
        string dir = Path.GetDirectoryName(exePath) ?? "";
        if (!CanWriteDirectory(dir))
        {
            error = Lang.T("Папка с программой защищена от записи.", "The app's folder is write-protected.", "Тека з програмою захищена від запису.");
            return false;
        }
        string discardPath = exePath + ".discard";
        TryDelete(discardPath);
        try
        {
            File.Move(exePath, discardPath);
        }
        catch (Exception ex)
        {
            error = Lang.T("Не удалось подготовить откат: ", "Couldn't prepare the rollback: ", "Не вдалося підготувати повернення: ") + ex.Message;
            return false;
        }
        try
        {
            File.Move(oldPath, exePath);
            return true;
        }
        catch (Exception ex)
        {
            try { if (File.Exists(discardPath) && !File.Exists(exePath)) File.Move(discardPath, exePath); } catch { }
            error = Lang.T("Не удалось восстановить прошлую версию: ", "Couldn't restore the previous version: ", "Не вдалося відновити попередню версію: ") + ex.Message;
            return false;
        }
    }

    public static bool RollbackAndSaveState(string dataDir, string exePath, string currentVersion, out string error)
    {
        if (!RollbackExecutable(exePath, out error)) return false;
        try
        {
            UpdateState st = LoadState(dataDir);
            st.skippedVersion = currentVersion == "dev" ? "" : currentVersion;
            st.prevVersion = "";
            st.stagedVersion = "";
            st.bootVersion = "";
            st.bootFails = 0;
            st.bootConfirmed = false;
            SaveState(dataDir, st);
        }
        catch { }
        return true;
    }

    HttpClient CreateHttpClient(TimeSpan timeout)
    {
        HttpClient c;
        if (customHandler != null)
        {
            c = new HttpClient(customHandler, false);
        }
        else
        {
            var h = new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
                AllowAutoRedirect = true
            };
            c = new HttpClient(h, true);
        }
        c.DefaultRequestHeaders.UserAgent.ParseAdd("ChessCoach/" + currentVersion);
        c.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        c.Timeout = timeout;
        return c;
    }

    public static async Task DownloadAndVerifyAsync(HttpClient client, ReleaseInfo info, string destPath, Action<int> onProgress, CancellationToken ct)
    {
        TryDelete(destPath);
        try
        {
            using (var resp = await client.GetAsync(info.DownloadUrl, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false))
            {
                if (!resp.IsSuccessStatusCode)
                    throw new IOException(Lang.T("Сервер вернул HTTP ", "The server returned HTTP ", "Сервер повернув HTTP ") + (int)resp.StatusCode + ".");
                if (resp.RequestMessage != null && resp.RequestMessage.RequestUri != null && resp.RequestMessage.RequestUri.Scheme != Uri.UriSchemeHttps)
                    throw new IOException(Lang.T("Перенаправление на незащищённый адрес отклонено.", "A redirect to an insecure address was rejected.", "Переспрямування на незахищену адресу відхилено."));

                long totalRead = 0;
                int lastPct = -1;
                var sw = Stopwatch.StartNew();
                byte[] buffer = new byte[64 * 1024];
                using (var sha = SHA256.Create())
                using (var src = await resp.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None, 64 * 1024))
                {
                    int read;
                    while ((read = await src.ReadAsync(buffer, 0, buffer.Length, ct).ConfigureAwait(false)) > 0)
                    {
                        totalRead += read;
                        if (totalRead > info.Size)
                            throw new InvalidDataException(Lang.T("Размер скачанного файла превышает заявленный.", "The downloaded file is larger than declared.", "Розмір завантаженого файлу перевищує заявлений."));
                        await dst.WriteAsync(buffer, 0, read, ct).ConfigureAwait(false);
                        sha.TransformBlock(buffer, 0, read, null, 0);
                        if (onProgress != null && info.Size > 0)
                        {
                            int pct = (int)Math.Min(100, (totalRead * 100L) / info.Size);
                            if (pct != lastPct && (pct >= lastPct + 2 || pct == 100 || sw.ElapsedMilliseconds >= 200))
                            {
                                lastPct = pct;
                                sw.Restart();
                                onProgress(pct);
                            }
                        }
                    }
                    sha.TransformFinalBlock(new byte[0], 0, 0);
                    await dst.FlushAsync(ct).ConfigureAwait(false);
                    if (totalRead != info.Size)
                        throw new InvalidDataException(Lang.T("Файл скачался не полностью (", "The file was not fully downloaded (", "Файл завантажився не повністю (") + totalRead + Lang.T(" из ", " of ", " з ") + info.Size + Lang.T(" байт).", " bytes).", " байтів)."));

                    string computed = BytesToHex(sha.Hash);
                    if (!string.Equals(computed, info.Sha256Hex, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException(Lang.T("Контрольная сумма SHA-256 не совпала.", "The SHA-256 checksum didn't match.", "Контрольна сума SHA-256 не збіглася."));
                }
            }
        }
        catch
        {
            TryDelete(destPath);
            throw;
        }
    }

    static string BytesToHex(byte[] bytes)
    {
        var sb = new StringBuilder(bytes.Length * 2);
        for (int i = 0; i < bytes.Length; i++) sb.Append(bytes[i].ToString("x2"));
        return sb.ToString();
    }

    public bool IsReadyToRestart
    {
        get
        {
            lock (sync)
            {
                return status == "ready" || !string.IsNullOrEmpty(state.stagedVersion);
            }
        }
    }

    public string ReleaseUrl
    {
        get
        {
            lock (sync)
            {
                return IsAllowedReleasePageUrl(releaseUrl) ? releaseUrl : DefaultReleasePage;
            }
        }
    }

    public void MarkBootSucceeded()
    {
        bool changed = false;
        lock (sync)
        {
            if (!state.bootConfirmed || state.bootFails != 0 || !string.IsNullOrEmpty(state.stagedVersion))
            {
                state.bootVersion = currentVersion;
                state.bootFails = 0;
                state.bootConfirmed = true;
                state.stagedVersion = "";
                if (status == "ready")
                {
                    status = currentVersion == "dev" ? "dev" : "idle";
                    latest = "";
                    progress = 0;
                }
                SaveStateQuiet();
                changed = true;
            }
            canRollback = File.Exists(exePath + ".old");
        }
        if (changed) Notify();
    }

    public void SetMode(string mode)
    {
        bool startPending = false;
        lock (sync)
        {
            state.mode = NormalizeMode(mode);
            SaveStateQuiet();
            if (state.mode == "auto" && !busy && pendingRelease != null && status == "available")
                startPending = true;
        }
        Notify();
        if (startPending)
        {
            Task ignored = InstallPendingAsync();
        }
    }

    public bool RollbackCurrent(out string err)
    {
        lock (sync)
        {
            if (busy)
            {
                err = Lang.T("Дождись окончания проверки или загрузки обновления.", "Wait for the update check or download to finish.", "Зачекай, доки завершиться перевірка або завантаження оновлення.");
                error = err;
                status = "error";
                Notify();
                return false;
            }
            if (!RollbackAndSaveState(dataDir, exePath, currentVersion, out err))
            {
                error = err;
                writable = CanWriteDirectory(exeDir);
                canRollback = File.Exists(exePath + ".old");
                status = writable ? "error" : "readonly";
                Notify();
                return false;
            }
            state = LoadState(dataDir);
            canRollback = false;
            return true;
        }
    }

    bool IsCooldownActiveLocked()
    {
        if (string.IsNullOrEmpty(state.lastCheckUtc)) return false;
        DateTime lastDt;
        if (!DateTime.TryParse(state.lastCheckUtc, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out lastDt))
            return false;
        TimeSpan elapsed = DateTime.UtcNow - lastDt;
        return elapsed >= TimeSpan.Zero && elapsed < CheckInterval;
    }

    public async Task CheckAsync(bool manual)
    {
        bool shouldDownload = false;
        ReleaseInfo toDownload = null;

        lock (sync)
        {
            if (busy) return;
            writable = CanWriteDirectory(exeDir);
            canRollback = File.Exists(exePath + ".old");
            if (currentVersion == "dev")
            {
                status = "dev";
                error = "";
                if (manual) Notify();
                return;
            }
            if (!string.IsNullOrEmpty(state.stagedVersion) || status == "ready")
            {
                if (manual) Notify();
                return;
            }
            if (!manual)
            {
                if (state.mode == "off") return;
                if (IsCooldownActiveLocked()) return;
            }
            busy = true;
            manualFlow = manual;
            error = "";
            if (manual)
            {
                status = "checking";
                Notify();
            }
        }

        try
        {
            string json;
            using (var client = CreateHttpClient(TimeSpan.FromSeconds(15)))
            using (var resp = await client.GetAsync(apiUrl).ConfigureAwait(false))
            {
                int code = (int)resp.StatusCode;
                if (code == 403 || code == 429)
                {
                    lock (sync)
                    {
                        state.lastCheckUtc = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                        SaveStateQuiet();
                    }
                    throw new IOException(Lang.T("Превышен лимит запросов к GitHub API. Попробуй позже.", "GitHub API rate limit exceeded. Try again later.", "Перевищено ліміт запитів до GitHub API. Спробуй пізніше."));
                }
                if (!resp.IsSuccessStatusCode)
                    throw new IOException(Lang.T("GitHub API вернул HTTP ", "The GitHub API returned HTTP ", "GitHub API повернув HTTP ") + code + ".");
                json = await resp.Content.ReadAsStringAsync().ConfigureAwait(false);
            }

            ReleaseInfo rel = ParseReleaseJson(json);

            lock (sync)
            {
                state.lastCheckUtc = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                SaveStateQuiet();
                releaseUrl = rel.HtmlUrl;

                if (!IsNewerVersion(currentVersion, rel.TagName))
                {
                    pendingRelease = null;
                    latest = "";
                    status = manual ? "uptodate" : "idle";
                    busy = false;
                    Notify();
                    return;
                }

                if (!manual && string.Equals(rel.TagName, state.skippedVersion, StringComparison.OrdinalIgnoreCase))
                {
                    pendingRelease = null;
                    latest = "";
                    status = "idle";
                    busy = false;
                    return;
                }

                latest = rel.TagName;
                writable = CanWriteDirectory(exeDir);
                if (!writable)
                {
                    pendingRelease = null;
                    status = "readonly";
                    busy = false;
                    Notify();
                    return;
                }

                if (state.mode == "auto")
                {
                    toDownload = rel;
                    shouldDownload = true;
                }
                else
                {
                    pendingRelease = rel;
                    status = "available";
                    busy = false;
                    Notify();
                    return;
                }
            }
        }
        catch (Exception ex)
        {
            lock (sync)
            {
                busy = false;
                if (manual)
                {
                    error = FriendlyError(ex);
                    status = "error";
                }
            }
            if (manual) Notify();
            return;
        }

        if (shouldDownload && toDownload != null)
            await DownloadAndApplyInternalAsync(toDownload, manual).ConfigureAwait(false);
    }

    public async Task InstallPendingAsync()
    {
        ReleaseInfo rel;
        lock (sync)
        {
            if (busy || pendingRelease == null) return;
            writable = CanWriteDirectory(exeDir);
            if (!writable)
            {
                status = "readonly";
                Notify();
                return;
            }
            rel = pendingRelease;
            busy = true;
            manualFlow = true;
            error = "";
        }
        await DownloadAndApplyInternalAsync(rel, true).ConfigureAwait(false);
    }

    async Task DownloadAndApplyInternalAsync(ReleaseInfo rel, bool manual)
    {
        lock (sync)
        {
            status = "downloading";
            latest = rel.TagName;
            releaseUrl = rel.HtmlUrl;
            progress = 0;
            manualFlow = manual;
            error = "";
        }
        Notify();

        string newPath = exePath + ".new";
        try
        {
            using (var client = CreateHttpClient(TimeSpan.FromMinutes(10)))
            {
                await DownloadAndVerifyAsync(client, rel, newPath, delegate(int pct)
                {
                    lock (sync) { progress = pct; }
                    Notify();
                }, CancellationToken.None).ConfigureAwait(false);
            }

            SwapExecutable(exePath, newPath);

            lock (sync)
            {
                state.prevVersion = currentVersion;
                state.stagedVersion = rel.TagName;
                state.skippedVersion = "";
                state.bootVersion = rel.TagName;
                state.bootFails = 0;
                state.bootConfirmed = false;
                SaveStateQuiet();
                pendingRelease = null;
                canRollback = File.Exists(exePath + ".old");
                status = "ready";
                latest = rel.TagName;
                progress = 100;
                busy = false;
            }
            Notify();
        }
        catch (Exception ex)
        {
            TryDelete(newPath);
            lock (sync)
            {
                busy = false;
                pendingRelease = rel;
                error = FriendlyError(ex);
                status = "error";
            }
            Notify();
        }
    }

    static string FriendlyError(Exception ex)
    {
        if (ex is TaskCanceledException) return Lang.T("Превышено время ожидания ответа.", "The response timed out.", "Перевищено час очікування відповіді.");
        if (ex is HttpRequestException)
        {
            if (ex.InnerException != null && !string.IsNullOrEmpty(ex.InnerException.Message))
                return Lang.T("Нет соединения: ", "No connection: ", "Немає з'єднання: ") + ex.InnerException.Message;
            return Lang.T("Нет соединения с сервером обновлений.", "No connection to the update server.", "Немає з'єднання із сервером оновлень.");
        }
        return ex.Message;
    }

    void SaveStateQuiet()
    {
        try { SaveState(dataDir, state); }
        catch { }
    }

    void Notify()
    {
        Action cb = OnStatusChanged;
        if (cb != null) cb();
    }

    public string BuildStatusJson()
    {
        var d = new Dictionary<string, object>();
        lock (sync)
        {
            d["current"] = currentVersion;
            d["mode"] = NormalizeMode(state.mode);
            d["status"] = status;
            d["latest"] = latest ?? "";
            d["prev"] = state.prevVersion ?? "";
            d["progress"] = progress;
            d["error"] = error ?? "";
            d["writable"] = writable;
            d["canRollback"] = canRollback;
            d["releaseUrl"] = IsAllowedReleasePageUrl(releaseUrl) ? releaseUrl : DefaultReleasePage;
            d["lastCheck"] = state.lastCheckUtc ?? "";
            d["manual"] = manualFlow;
            d["staged"] = !string.IsNullOrEmpty(state.stagedVersion) || status == "ready";
        }
        return new JavaScriptSerializer().Serialize(d);
    }
}
