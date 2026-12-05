type Listener = (token: string | null) => void;

let accessToken: string | null = null;
const listeners = new Set<Listener>();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('spotearn-auth') : null;

function emit() {
  listeners.forEach((listener) => listener(accessToken));
}

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  emit();
  channel?.postMessage({ type: 'token', token });
}

export function subscribeToken(listener: Listener) {
  listeners.add(listener);
  listener(accessToken);
  return () => listeners.delete(listener);
}

if (channel) {
  channel.onmessage = (event) => {
    if (event.data?.type === 'token') {
      accessToken = event.data.token;
      emit();
    }
  };
}
