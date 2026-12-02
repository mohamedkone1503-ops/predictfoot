"use client";
import { useRef, useState } from "react";
import { ImageError, prepareImage, type Prepared } from "./image";
import type { ScanT } from "./strings";

/** Option A (camera), option B (gallery) and the typed combo. */
export function Capture({ t, onImage, onText, busy }: { t: ScanT; onImage(p: Prepared): void; onText(s: string): void; busy: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<Prepared | null>(null);
  const [err, setErr] = useState("");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  const pick = async (f: File | undefined) => {
    setErr("");
    if (!f) return;
    try {
      setImg(await prepareImage(f));
    } catch (e) {
      const c = e instanceof ImageError ? e.message : "decode";
      setErr(t(c === "format" ? "err_format" : c === "big" ? "err_big" : "err_decode"));
    }
  };

  return (
    <section className="card sc-capture">
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={gal} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />

      {img ? (
        <div className="sc-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.preview} alt="" />
          <div className="sc-preview-act">
            <button className="btn" onClick={() => { setImg(null); cam.current?.click(); }} disabled={busy}>↺ {t("retake")}</button>
            <button className="btn primary" onClick={() => onImage(img)} disabled={busy}>✨ {t("read")}</button>
          </div>
        </div>
      ) : (
        <div className="sc-options">
          <button className="sc-opt main" onClick={() => cam.current?.click()}>
            <span className="sc-ico" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            </span>
            <b>{t("takePhoto")}</b>
            <small>{t("takePhotoSub")}</small>
          </button>
          <button className="sc-opt" onClick={() => gal.current?.click()}>
            <span className="sc-ico" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 17-5-5-9 8" /></svg>
            </span>
            <b>{t("importImg")}</b>
            <small>{t("importImgSub")}</small>
          </button>
          <button className={`sc-opt ${typing ? "on" : ""}`} onClick={() => setTyping((x) => !x)}>
            <span className="sc-ico" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></svg>
            </span>
            <b>{t("typeIt")}</b>
            <small>{t("typeItSub")}</small>
          </button>
        </div>
      )}

      {typing && !img && (
        <div className="sc-type">
          <textarea rows={5} value={text} placeholder={t("typeHint")} onChange={(e) => setText(e.target.value.slice(0, 4000))} />
          <button className="btn primary block" disabled={busy} onClick={() => (text.trim() ? onText(text) : setErr(t("err_empty")))}>✨ {t("readText")}</button>
        </div>
      )}
      {err && <p className="sc-err" role="alert">{err}</p>}
      <p className="faint sc-small">🔒 {t("privacy")}</p>
    </section>
  );
}
