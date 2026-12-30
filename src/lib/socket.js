import { io } from 'socket.io-client';
import { getToken } from './auth.js';
import { API_BASE } from './api.js';

let sharedSocket = null;
let currentToken = null;

export function getSocket() {
  const token = getToken();
  if (!sharedSocket) {
    currentToken = token;
    sharedSocket = io(API_BASE || undefined, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: true,
      withCredentials: true,
      auth: { token },
    });
  } else if (token !== currentToken) {
    currentToken = token;
    sharedSocket.auth = { token };
    if (sharedSocket.connected && token) {
      sharedSocket.emit('auth:identify', { token });
    } else {
      sharedSocket.connect();
    }
  }
  return sharedSocket;
}

export function disconnectSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    currentToken = null;
  }
}
