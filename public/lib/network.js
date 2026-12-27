// İnternet durumu: telefonda Capacitor Network eklentisi (Wi-Fi / mobil veri ayrımı), bilgisayarda navigator.onLine.
const plugin = () => globalThis.Capacitor?.Plugins?.Network || null;

// { connected, wifi }
export async function getNetwork() {
  const net = plugin();
  if (!net) return { connected: navigator.onLine !== false, wifi: true };
  try {
    const s = await net.getStatus();
    return { connected: Boolean(s.connected), wifi: s.connectionType === 'wifi' };
  } catch {
    return { connected: navigator.onLine !== false, wifi: false };
  }
}
