// Android geri tuşu: normal uygulamalardaki gibi önce açık pencereyi/paneli kapatır, sonra bir önceki ekrana döner.
// Kitaplıkta iki kez basılınca uygulamadan çıkar. Tarayıcıda (masaüstü) hiçbir şey yapmaz.

const EXIT_WINDOW_MS = 2000;

// deps: { closeOverlays(): boolean, currentView(): 'home'|'toc'|'reader'|'status', activeTab(): string,
//         showLibraryTab(), goHome(), toast(text) }
export function setupBackButton(deps) {
  const app = globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins?.App : null;
  if (!app) return;
  let lastPress = 0;

  app.addListener('backButton', () => {
    // 1) Açık pencere, panel ya da metin seçimi varsa önce onu kapat
    if (deps.closeOverlays()) return;

    const view = deps.currentView();
    // 2) Okuyucu / bölüm listesi: geldiğin ekrana dön (uygulama içinde geçmiş yoksa kitaplığa)
    if (view !== 'home') {
      if (history.state?.inApp) history.back();
      else deps.goHome();
      return;
    }
    // 3) Defter / Kelimeler / İstatistik → Kitaplık sekmesi
    if (deps.activeTab() !== 'library') {
      deps.showLibraryTab();
      return;
    }
    // 4) Kitaplıkta: yanlışlıkla çıkmamak için iki kez bas
    const now = Date.now();
    if (now - lastPress < EXIT_WINDOW_MS) {
      app.exitApp();
      return;
    }
    lastPress = now;
    deps.toast('Çıkmak için tekrar geri tuşuna bas');
  });
}
