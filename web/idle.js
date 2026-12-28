// Долгий расчёт кусками: между кусками браузер рисует кадры и отвечает на нажатия.
const SLICE = 12; // мс работы подряд

// Ждём, пока браузеру нечем заняться. В свёрнутом окне простоя не бывает и таймеры идут раз в секунду, поэтому там — канал сообщений.
// Отдаёт, сколько мс простоя осталось до следующего кадра: дольше работать нельзя, иначе кадр опоздает.
const pause = () => new Promise(ok => {
  if (typeof requestIdleCallback === 'function' && !document.hidden) return requestIdleCallback(d => ok(d.didTimeout ? 4 : d.timeRemaining()), { timeout: 50 });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); ok(SLICE); };
  port2.postMessage(0);
});

// Прокручивает генератор до конца и возвращает его результат. Каждый yield — место, где расчёт можно прервать.
export async function sliced(it, ms = SLICE) {
  for (;;) {
    const free = await pause();
    // Хотя бы один шаг за раз, но не дольше простоя: заставка и окно рисуются без пропусков.
    const end = performance.now() + Math.max(2, Math.min(ms, free - 1));
    do { const r = it.next(); if (r.done) return r.value; } while (performance.now() < end);
  }
}
// То же самое за один раз, без пауз.
export function drain(it) { for (;;) { const r = it.next(); if (r.done) return r.value; } }
