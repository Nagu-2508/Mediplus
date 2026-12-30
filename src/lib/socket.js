import { io } from 'socket.io-client';
import { getToken } from './auth.js';

let sharedSocket = null;
let currentToken = null;

export function getSocket() {
  const token = getToken();
  if (!sharedSocket) {
    currentToken = token;
    sharedSocket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: true,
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
