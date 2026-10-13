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

export const isWifi = async () => (await getNetwork()).wifi;

// fn({ connected, wifi }) internet değiştikçe çağrılır
export function onNetworkChange(fn) {
  const net = plugin();
  if (net) {
    net.addListener('networkStatusChange', (s) => fn({ connected: Boolean(s.connected), wifi: s.connectionType === 'wifi' }));
    return;
  }
  addEventListener('online', () => fn({ connected: true, wifi: true }));
  addEventListener('offline', () => fn({ connected: false, wifi: false }));
}
