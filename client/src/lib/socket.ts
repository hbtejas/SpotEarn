import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function connectSocket(token: string): Socket {
  if (socket) return socket;
  const url = (import.meta.env.VITE_SOCKET_URL as string | undefined) || window.location.origin;
  socket = io(url, { path: '/socket.io', auth: { token }, transports: ['websocket', 'polling'] });
  return socket;
}

export function getSocket(): Socket | null {
  if (!socket) {
    const token = localStorage.getItem('spotearn_token');
    if (token) socket = connectSocket(token);
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export function useSocketEvent<T = unknown>(event: string, handler: (payload: T) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    const listener = (payload: T) => ref.current(payload);
    s.on(event, listener);
    return () => { s.off(event, listener); };
  }, [event]);
}
