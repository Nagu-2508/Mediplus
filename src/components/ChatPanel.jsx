import React, { useEffect, useRef, useState } from 'react';
import { Send, Video, FileImage, CheckCheck, Lock } from 'lucide-react';
import PrescriptionCard from './PrescriptionCard.jsx';
import { formatTime } from '../lib/api.js';

/**
 * Shared real-time chat interface.
 * IMPORTANT: Video Call button is ONLY rendered when role === 'doctor'.
 */
export default function ChatPanel({
  role,
  senderName,
  peerName,
  request,
  messages = [],
  onSendMessage,
  onTyping,
  peerTyping = false,
  onStartVideoCall = null,
  onOpenRxUpload = null,
  onEndConsultation = null,
  disabled = false,
}) {
  const [text, setText] = useState('');
  const endRef = useRef(null);
  const typingTimerRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, peerTyping]);

  function handleChange(e) {
    setText(e.target.value);
    if (onTyping) {
      onTyping(true);
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => onTyping(false), 1200);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    onSendMessage(text.trim());
    setText('');
    onTyping?.(false);
  }

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-indigo-950/[0.04]">
      {/* Chat Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-gradient-to-r from-[#14172b] to-[#1f2547] px-4 py-2.5 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 font-display text-xs font-bold text-white shadow-sm">
            {(peerName || '?').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-bold text-white">
                {peerName}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-sky-200">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                Live
              </span>
            </div>
            <p className="text-[11px] text-slate-300/90">
              {request?.symptomCategory}
              {request?.village ? ` • ${request.village}` : ''}
            </p>
          </div>
        </div>

        {/* Doctor-ONLY controls */}
        {role === 'doctor' && !disabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onStartVideoCall && (
              <button
                type="button"
                onClick={onStartVideoCall}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-sky-400"
              >
                <Video className="h-3.5 w-3.5" />
                Video Call
              </button>
            )}
            {onOpenRxUpload && (
              <button
                type="button"
                onClick={onOpenRxUpload}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-indigo-400"
              >
                <FileImage className="h-3.5 w-3.5" />
                Paper Rx
              </button>
            )}
            {onEndConsultation && (
              <button
                type="button"
                onClick={onEndConsultation}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 ring-1 ring-rose-400/30 transition hover:bg-rose-500/35 hover:text-white"
              >
                End
              </button>
            )}
          </div>
        )}

        {role === 'patient' && !disabled && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-medium text-indigo-100">
            <Lock className="h-3 w-3 text-sky-300" />
            Doctor-controlled video
          </span>
        )}
      </div>

      {/* Messages area */}
      <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#f3f4fa] px-4 py-3 nice-scroll">
        {request?.description && (
          <div className="mx-auto max-w-md rounded-xl border border-indigo-100 bg-white px-3.5 py-2.5 text-center shadow-2xs">
            <div className="text-[9px] font-bold uppercase tracking-widest text-indigo-600">
              Request #{request.seq} • {request.symptomCategory}
            </div>
            <p className="mt-0.5 text-xs text-slate-700">“{request.description}”</p>
          </div>
        )}

        {messages.map((m) => {
          if (m.type === 'system') {
            return (
              <div key={m.id} className="flex justify-center py-0.5">
                <span className="rounded-full bg-white px-3 py-0.5 text-[10px] font-medium text-slate-500 shadow-2xs ring-1 ring-slate-200/70">
                  {m.text}
                </span>
              </div>
            );
          }

          const isMine = m.senderRole === role;

          if (m.type === 'prescription' && m.prescription) {
            return (
              <div
                key={m.id}
                className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                <div className="space-y-1">
                  <div
                    className={`text-[10px] font-semibold text-slate-500 ${
                      isMine ? 'text-right' : 'text-left'
                    }`}
                  >
                    {m.senderName} • {formatTime(m.createdAt)}
                  </div>
                  <PrescriptionCard prescription={m.prescription} compact />
                </div>
              </div>
            );
          }

          return (
            <div
              key={m.id}
              className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-3.5 py-2 shadow-2xs sm:max-w-[72%] ${
                  isMine
                    ? 'rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                    : 'rounded-bl-md border border-slate-200/80 bg-white text-slate-800'
                }`}
              >
                {!isMine && (
                  <div className="mb-0.5 text-[10px] font-bold text-indigo-600">
                    {m.senderName}
                  </div>
                )}
                <p className="whitespace-pre-wrap text-xs leading-relaxed sm:text-sm">
                  {m.text}
                </p>
                <div
                  className={`mt-0.5 flex items-center justify-end gap-1 text-[9px] ${
                    isMine ? 'text-indigo-100/90' : 'text-slate-400'
                  }`}
                >
                  <span>{formatTime(m.createdAt)}</span>
                  {isMine && <CheckCheck className="h-3 w-3" />}
                </div>
              </div>
            </div>
          );
        })}

        {peerTyping && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500 shadow-2xs">
              <span>{peerName} typing</span>
              <span className="inline-flex gap-0.5">
                <span className="h-1 w-1 animate-bounce rounded-full bg-indigo-500" />
                <span className="h-1 w-1 animate-bounce rounded-full bg-indigo-500 [animation-delay:0.15s]" />
                <span className="h-1 w-1 animate-bounce rounded-full bg-indigo-500 [animation-delay:0.3s]" />
              </span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input box */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-200/80 bg-white p-2.5"
      >
        <input
          type="text"
          value={text}
          onChange={handleChange}
          disabled={disabled}
          placeholder={
            disabled ? 'Consultation ended.' : `Message ${peerName}...`
          }
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 sm:text-sm"
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-45"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
