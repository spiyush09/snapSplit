import { Camera } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';

export function ReceiptCamera({ onPhoto, onClose, onUpload }: {
  onPhoto: (photo: Blob) => void;
  onClose: () => void;
  onUpload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let closed = false;
    let stream: MediaStream | undefined;
    function stop() {
      stream?.getTracks().forEach(track => track.stop());
    }
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
      audio: false,
    }).then(camera => {
      stream = camera;
      if (closed) return stop();
      video.current!.srcObject = camera;
    }).catch(() => setFailed(true));
    return () => {
      closed = true;
      stop();
      modal.close();
    };
  }, []);

  function capture() {
    const preview = video.current!;
    const canvas = document.createElement('canvas');
    canvas.width = preview.videoWidth;
    canvas.height = preview.videoHeight;
    canvas.getContext('2d')!.drawImage(preview, 0, 0);
    canvas.toBlob(photo => {
      if (!dialog.current?.open) return;
      if (!photo) return setFailed(true);
      onClose();
      onPhoto(photo);
    }, 'image/jpeg', 0.95);
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="camera-title"
      className="m-auto w-[min(94vw,44rem)] rounded-card bg-surface p-5 text-ink backdrop:bg-black/60">
      <h2 id="camera-title" className="h2">Take a photo</h2>
      {failed ? (
        <p className="my-4" role="alert">Camera unavailable. Allow camera access in your browser or upload a photo.</p>
      ) : (
        <>
          <p className="my-3 text-sub">Keep all four corners in view and hold the camera steady.</p>
          <video ref={video} autoPlay playsInline muted onPlaying={() => setReady(true)}
            className="mb-4 max-h-[55svh] w-full rounded-chip bg-black" />
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        {failed ? <Button onClick={() => { onClose(); onUpload(); }}>Upload image</Button> :
          <Button icon={<Camera size={18} />} disabled={!ready} onClick={capture}>Capture bill</Button>}
      </div>
    </dialog>
  );
}
