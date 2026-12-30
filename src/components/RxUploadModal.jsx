import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, X, Send, RotateCcw, FileImage, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';

export default function RxUploadModal({ isOpen, onClose, consultation, onUploaded }) {
  const [mode, setMode] = useState('upload');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [pharmacyHint, setPharmacyHint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    if (mode === 'camera' && !previewUrl) startCamera();
    else stopCamera();
    return () => stopCamera();
  }, [isOpen, mode, previewUrl]);

  async function startCamera() {
    setCameraError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera unavailable. Use Photo Upload instead.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCameraError('Could not access camera. Please upload an image file instead.');
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  function captureSnapshot() {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    setFile(null);
    setPreviewUrl(canvas.toDataURL('image/jpeg', 0.9));
    stopCamera();
  }

  function handleFileChange(e) {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      return;
    }
    setError('');
    setFile(selected);
    const reader = new FileReader();
    reader.onload = () => setPreviewUrl(reader.result);
    reader.readAsDataURL(selected);
  }

  function resetPhoto() {
    setFile(null);
    setPreviewUrl('');
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!previewUrl) {
      setError('Attach or capture a photo of the handwritten prescription.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let res;
      if (file) {
        const fd = new FormData();
        fd.append('photo', file);
        fd.append('notes', notes);
        fd.append('pharmacyHint', pharmacyHint);
        res = await api.uploadPrescriptionFile(consultation.id, fd);
      } else {
        res = await api.uploadPrescriptionDataUrl(consultation.id, {
          imageDataUrl: previewUrl,
          notes,
          pharmacyHint,
        });
      }
      onUploaded?.(res.prescription);
      resetPhoto();
      setNotes('');
      setPharmacyHint('');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen || !consultation) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl animate-slide-up nice-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Handwritten Paper Rx
            </span>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
              Send Prescription Photo
            </h3>
            <p className="text-[11px] text-slate-500">
              For <strong className="text-slate-800">{consultation.patientName}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!previewUrl && (
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                mode === 'upload' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Upload
            </button>
            <button
              type="button"
              onClick={() => setMode('camera')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                mode === 'camera' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Camera
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {previewUrl ? (
            <div className="overflow-hidden rounded-xl border border-indigo-200 bg-slate-50">
              <img src={previewUrl} alt="Rx preview" className="max-h-52 w-full object-contain" />
              <div className="flex items-center justify-between border-t border-indigo-100 bg-indigo-50 px-3 py-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Ready
                </span>
                <button
                  type="button"
                  onClick={resetPhoto}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Change
                </button>
              </div>
            </div>
          ) : mode === 'upload' ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-8 text-center transition hover:border-indigo-400">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                <FileImage className="h-5 w-5" />
              </div>
              <div className="text-xs font-bold text-slate-800">Select prescription photo</div>
              <div className="mt-0.5 text-[10px] text-slate-500">JPG, PNG, or WEBP</div>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="overflow-hidden rounded-xl bg-slate-900">
              {cameraError ? (
                <div className="p-5 text-center text-xs text-rose-200">{cameraError}</div>
              ) : (
                <>
                  <video ref={videoRef} autoPlay playsInline muted className="h-48 w-full object-cover" />
                  <div className="flex justify-center bg-slate-950 p-2.5">
                    <button
                      type="button"
                      onClick={captureSnapshot}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-slate-900"
                    >
                      <Camera className="h-3.5 w-3.5 text-indigo-600" />
                      Capture
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dosage / advice notes (optional)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
          />
          <input
            type="text"
            value={pharmacyHint}
            onChange={(e) => setPharmacyHint(e.target.value)}
            placeholder="Medical shop note (optional)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
          />

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !previewUrl}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? 'Sending...' : 'Send Photo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
