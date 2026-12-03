"use client";
import { useRef, useState } from "react";
import { ImageError, MAX_IMAGES, prepareImage, type Prepared } from "./image";
import type { ScanT } from "./strings";

/** Option A (camera), option B (gallery, up to 4 screenshots of one coupon) and the typed combo. */
export function Capture({ t, onImages, onText, busy }: { t: ScanT; onImages(p: Prepared[]): void; onText(s: string): void; busy: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [imgs, setImgs] = useState<Prepared[]>([]);
  const [err, setErr] = useState("");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  const pick = async (files: FileList | null) => {
    setErr("");
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const room = MAX_IMAGES - imgs.length;
    if (list.length > room) setErr(t("err_many"));
    const out: Prepared[] = [];
    for (const f of list.slice(0, Math.max(0, room))) {
      try {
        out.push(await prepareImage(f));
      } catch (e) {
        const c = e instanceof ImageError ? e.message : "decode";
        setErr(t(c === "format" ? "err_format" : c === "big" ? "err_big" : "err_decode"));
      }
    }
    if (out.length) setImgs((cur) => [...cur, ...out].slice(0, MAX_IMAGES));
  };

  return (
    <section className="card sc-capture">
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      <input ref={gal} type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />

      {imgs.length ? (
        <div className="sc-preview">
          <div className={`sc-shots n${imgs.length}`}>
            {imgs.map((im, i) => (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.preview} alt={t("shotN", { n: i + 1 })} />
                {imgs.length > 1 && <figcaption>{i + 1}</figcaption>}
                <button className="sc-shot-x" aria-label={t("remove")} onClick={() => setImgs(imgs.filter((_, j) => j !== i))} disabled={busy}>×</button>
              </figure>
            ))}
          </div>
          {imgs.length < MAX_IMAGES && (
            <div className="sc-addshot">
              <button className="btn sm" onClick={() => gal.current?.click()} disabled={busy}>＋ {t("addShot")}</button>
              <button className="btn sm" aria-label={t("takePhoto")} onClick={() => cam.current?.click()} disabled={busy}>📷</button>
            </div>
          )}
          <p className="faint sc-small" style={{ textAlign: "center", margin: 0 }}>{t("shotsHint")}</p>
          <div className="sc-preview-act">
            <button className="btn" onClick={() => { setImgs([]); setErr(""); }} disabled={busy}>↺ {t("retake")}</button>
            <button className="btn primary" onClick={() => onImages(imgs)} disabled={busy}>✨ {t("read")}</button>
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

      {typing && !imgs.length && (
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
