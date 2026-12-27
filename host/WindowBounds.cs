// Сохранение и восстановление размера и положения окна программы (window.json).
// Компилируется csc.exe (.NET Framework 4.6.2, C# 5).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

class WindowPlacement
{
    public int X;
    public int Y;
    public int Width;
    public int Height;
    public bool Maximized;
}

static class WindowBoundsStore
{
    const int MinVisibleWidth = 100;
    const int MinVisibleHeight = 50;

    public static string FilePath(string dataDir)
    {
        return Path.Combine(dataDir, "window.json");
    }

    public static void Save(string dataDir, Rectangle normalBounds, bool maximized)
    {
        if (string.IsNullOrEmpty(dataDir)) return;
        if (normalBounds.Width <= 0 || normalBounds.Height <= 0) return;
        try
        {
            Directory.CreateDirectory(dataDir);
            var d = new Dictionary<string, object>();
            d["x"] = normalBounds.X;
            d["y"] = normalBounds.Y;
            d["w"] = normalBounds.Width;
            d["h"] = normalBounds.Height;
            d["max"] = maximized;
            string json = new JavaScriptSerializer().Serialize(d);
            string path = FilePath(dataDir);
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, json, new UTF8Encoding(false));
            if (File.Exists(path)) File.Replace(tmp, path, null);
            else File.Move(tmp, path);
        }
        catch { }
    }

    public static bool TryLoad(string dataDir, Rectangle[] workAreas, Size minSize, out WindowPlacement result)
    {
        result = null;
        if (string.IsNullOrEmpty(dataDir) || workAreas == null || workAreas.Length == 0) return false;
        string path = FilePath(dataDir);
        if (!File.Exists(path)) return false;
        try
        {
            string json = File.ReadAllText(path, Encoding.UTF8);
            var d = new JavaScriptSerializer().DeserializeObject(json) as Dictionary<string, object>;
            if (d == null) return false;
            int x, y, w, h;
            if (!TryGetInt(d, "x", out x) || !TryGetInt(d, "y", out y) || !TryGetInt(d, "w", out w) || !TryGetInt(d, "h", out h))
                return false;
            if (w <= 0 || h <= 0) return false;
            if (w < minSize.Width) w = minSize.Width;
            if (h < minSize.Height) h = minSize.Height;

            var rect = new Rectangle(x, y, w, h);
            bool visible = false;
            for (int i = 0; i < workAreas.Length; i++)
            {
                Rectangle inter = Rectangle.Intersect(rect, workAreas[i]);
                if (inter.Width >= MinVisibleWidth && inter.Height >= MinVisibleHeight)
                {
                    visible = true;
                    break;
                }
            }
            if (!visible) return false;

            bool max = false;
            object mv;
            if (d.TryGetValue("max", out mv) && mv != null)
            {
                if (mv is bool) max = (bool)mv;
                else bool.TryParse(Convert.ToString(mv, CultureInfo.InvariantCulture), out max);
            }

            result = new WindowPlacement { X = x, Y = y, Width = w, Height = h, Maximized = max };
            return true;
        }
        catch
        {
            return false;
        }
    }

    static bool TryGetInt(Dictionary<string, object> d, string key, out int value)
    {
        value = 0;
        object v;
        if (!d.TryGetValue(key, out v) || v == null) return false;
        try
        {
            value = Convert.ToInt32(v, CultureInfo.InvariantCulture);
            return true;
        }
        catch
        {
            return false;
        }
    }
}
