// Проверка кода: npm run lint. Ловит необъявленные имена (такая ошибка уже ломала «Свои ошибки»).
export default [{ ignores: ["web/lib/**", "web/sf/**", "tools/node/**", "tools/gemini-cli/**", "tools/dl/**"] }, {
  files: ["web/**/*.js", "tests/**/*.js", "tools/**/*.js"],
  languageOptions: { ecmaVersion: 2025, sourceType: "module", globals: {
    window:"readonly", document:"readonly", fetch:"readonly", setTimeout:"readonly", clearTimeout:"readonly", setInterval:"readonly", clearInterval:"readonly",
    console:"readonly", performance:"readonly", AudioContext:"readonly", addEventListener:"readonly", localStorage:"readonly", navigator:"readonly", requestAnimationFrame:"readonly", requestIdleCallback:"readonly", MessageChannel:"readonly",
    Blob:"readonly", URL:"readonly", getComputedStyle:"readonly", matchMedia:"readonly", location:"readonly", HTMLElement:"readonly", Event:"readonly", queueMicrotask:"readonly", structuredClone:"readonly", ResizeObserver:"readonly", innerWidth:"readonly", innerHeight:"readonly", Intl:"readonly", devicePixelRatio:"readonly", Worker:"readonly", Response:"readonly", indexedDB:"readonly", caches:"readonly", self:"readonly", process:"readonly", globalThis:"readonly", btoa:"readonly", atob:"readonly", TextEncoder:"readonly", TextDecoder:"readonly" } },
  rules: { "no-undef":"error", "no-unused-vars":["warn",{args:"none"}], "no-dupe-keys":"error", "no-unreachable":"error", "no-const-assign":"error", "no-self-assign":"warn", "no-use-before-define":"off", "no-redeclare":"error", "no-func-assign":"error", "no-import-assign":"error" }
}];
