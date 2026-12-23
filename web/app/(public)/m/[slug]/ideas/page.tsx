'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Dices, Heart, Shuffle, Sparkles } from 'lucide-react';

import { NailArt } from '@/components/NailArt';
import {
  COLORS,
  KINDS,
  LENGTHS,
  SHAPES,
  SKINS,
  describeIdea,
  getSavedIdeas,
  makeIdea,
  setPendingIdea,
  svgToJpeg,
  toggleSavedIdea,
  type IdeaPrefs,
  type NailIdea,
  type NailKind,
} from '@/lib/nail-ideas';

const STEPS = ['Colores', 'Estilo', 'Forma'] as const;
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export default function IdeasPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [step, setStep] = useState(0); // 0-2 preguntas, 3 resultados
  const [prefs, setPrefs] = useState<IdeaPrefs>({ colors: [], kinds: [], shape: null, length: null, skin: SKINS[1] });
  const [ideas, setIdeas] = useState<NailIdea[]>([]);
  const [saved, setSaved] = useState<NailIdea[]>([]);
  const [open, setOpen] = useState<NailIdea | null>(null);
  const [busy, setBusy] = useState(false);
  const bigRef = useRef<SVGSVGElement>(null);

  useEffect(() => setSaved(getSavedIdeas()), []);

  function roll(p: IdeaPrefs = prefs) {
    setIdeas(Array.from({ length: 6 }, () => makeIdea(p, newSeed())));
    setStep(3);
    window.scrollTo({ top: 0 });
  }

  function toggleColor(hex: string) {
    setPrefs((p) => ({
      ...p,
      colors: p.colors.includes(hex) ? p.colors.filter((c) => c !== hex) : [...p.colors, hex].slice(-3),
    }));
  }
  function toggleKind(k: NailKind) {
    setPrefs((p) => ({ ...p, kinds: p.kinds.includes(k) ? p.kinds.filter((x) => x !== k) : [...p.kinds, k] }));
  }

  async function want(idea: NailIdea) {
    if (!bigRef.current) return;
    setBusy(true);
    try {
      setPendingIdea(await svgToJpeg(bigRef.current), describeIdea(idea));
    } catch {
      setPendingIdea('', describeIdea(idea));
    }
    router.push(`/m/${slug}/agendar?idea=1`);
  }

  const isSaved = (i: NailIdea) => saved.some((s) => s.seed === i.seed);
  const chip = (on: boolean) =>
    'rounded-full border px-4 py-2 text-sm font-medium transition ' +
    (on ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface text-fg-soft');

  return (
    <main className="mx-auto max-w-3xl px-4 pb-32 pt-8">
      <header>
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
          <Dices size={14} /> Juega con ideas
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">¿No sabes qué hacerte?</h1>
        <p className="mt-2 text-sm text-fg-soft">
          Dinos qué te gusta y te mostramos combinaciones al azar. Son dibujos para inspirarte: el
          resultado real lo ajusta tu manicuri.
        </p>
      </header>

      {step < 3 && (
        <section className="card mt-6">
          <div className="flex items-center gap-2" aria-label={`Paso ${step + 1} de 3`}>
            {STEPS.map((s, i) => (
              <span key={s} className={'h-1.5 flex-1 rounded-full ' + (i <= step ? 'bg-primary' : 'bg-surface-2')} />
            ))}
          </div>

          {step === 0 && (
            <>
              <h2 className="mt-5 text-lg font-semibold">¿Qué colores te gustan?</h2>
              <p className="mt-1 text-sm text-fg-muted">Elige hasta 3, o ninguno y te sorprendemos.</p>
              <div className="mt-4 grid grid-cols-4 gap-3">
                {COLORS.map((c) => {
                  const on = prefs.colors.includes(c.hex);
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => toggleColor(c.hex)}
                      aria-pressed={on}
                      className="flex flex-col items-center gap-1.5 text-[11px] text-fg-soft"
                    >
                      <span
                        className={
                          'grid h-12 w-12 place-items-center rounded-full border border-border transition ' +
                          (on ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : '')
                        }
                        style={{ background: c.hex }}
                      >
                        {on && <Check size={18} className="rounded-full bg-black/40 p-0.5 text-white" />}
                      </span>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="mt-5 text-lg font-semibold">¿Qué estilo te llama?</h2>
              <p className="mt-1 text-sm text-fg-muted">Marca los que quieras. Sin marcar, mezclamos de todo.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {KINDS.map((k) => (
                  <button key={k.id} type="button" aria-pressed={prefs.kinds.includes(k.id)} onClick={() => toggleKind(k.id)} className={chip(prefs.kinds.includes(k.id))}>
                    {k.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="mt-5 text-lg font-semibold">Forma y largo</h2>
              <p className="mt-1 text-sm text-fg-muted">Si no eliges, probamos varias.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {SHAPES.map((s) => (
                  <button key={s.id} type="button" aria-pressed={prefs.shape === s.id} onClick={() => setPrefs((p) => ({ ...p, shape: p.shape === s.id ? null : s.id }))} className={chip(prefs.shape === s.id)}>
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {LENGTHS.map((l) => (
                  <button key={l.id} type="button" aria-pressed={prefs.length === l.id} onClick={() => setPrefs((p) => ({ ...p, length: p.length === l.id ? null : l.id }))} className={chip(prefs.length === l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
              <h3 className="mt-5 text-sm font-semibold">Tono de piel del dibujo</h3>
              <div className="mt-2 flex gap-3">
                {SKINS.map((s, i) => (
                  <button
                    key={s}
                    type="button"
                    aria-label={`Tono ${i + 1}`}
                    aria-pressed={prefs.skin === s}
                    onClick={() => setPrefs((p) => ({ ...p, skin: s }))}
                    className={'h-10 w-10 rounded-full border border-border ' + (prefs.skin === s ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : '')}
                    style={{ background: s }}
                  />
                ))}
              </div>
            </>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            {step > 0 ? (
              <button type="button" className="btn-ghost" onClick={() => setStep(step - 1)}>
                <ArrowLeft size={16} /> Atrás
              </button>
            ) : (
              <button type="button" className="btn-ghost" onClick={() => roll({ ...prefs, colors: [], kinds: [], shape: null, length: null })}>
                <Shuffle size={16} /> Sorpréndeme
              </button>
            )}
            {step < 2 ? (
              <button type="button" className="btn-primary" onClick={() => setStep(step + 1)}>
                Siguiente <ArrowRight size={16} />
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={() => roll()}>
                Ver ideas <Sparkles size={16} />
              </button>
            )}
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="mt-6">
          <div className="grid grid-cols-2 gap-3">
            {ideas.map((idea) => (
              <IdeaTile key={idea.seed} idea={idea} saved={isSaved(idea)} onOpen={() => setOpen(idea)} onSave={() => setSaved(toggleSavedIdea(idea))} />
            ))}
          </div>
          <div className="mt-5 flex gap-3">
            <button type="button" className="btn-ghost flex-1" onClick={() => setStep(0)}>
              Cambiar gustos
            </button>
            <button type="button" className="btn-primary flex-1" onClick={() => roll()}>
              <Shuffle size={16} /> Otras ideas
            </button>
          </div>
        </section>
      )}

      {saved.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-bold tracking-tight">Ideas guardadas</h2>
          <div className="mt-3 grid grid-cols-3 gap-3">
            {saved.map((idea) => (
              <IdeaTile key={idea.seed} idea={idea} saved onOpen={() => setOpen(idea)} onSave={() => setSaved(toggleSavedIdea(idea))} />
            ))}
          </div>
        </section>
      )}

      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true" onClick={() => !busy && setOpen(null)}>
          <div className="w-full max-w-md rounded-t-3xl bg-surface p-5 sm:rounded-3xl" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }} onClick={(e) => e.stopPropagation()}>
            <NailArt ref={bigRef} idea={open} className="w-full rounded-2xl" />
            <p className="mt-3 text-sm text-fg-soft">{describeIdea(open).replace('Me gusta esta idea: ', '')}</p>
            <p className="mt-1 text-xs text-fg-muted">Dibujo orientativo. Tu manicuri te dirá cómo quedaría y el precio.</p>
            <div className="mt-4 flex gap-3">
              <button type="button" className="btn-ghost" onClick={() => setSaved(toggleSavedIdea(open))}>
                <Heart size={16} fill={isSaved(open) ? 'currentColor' : 'none'} /> {isSaved(open) ? 'Guardada' : 'Guardar'}
              </button>
              <button type="button" className="btn-primary flex-1" disabled={busy} onClick={() => want(open)}>
                Quiero algo así <Sparkles size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function IdeaTile({ idea, saved, onOpen, onSave }: { idea: NailIdea; saved: boolean; onOpen: () => void; onSave: () => void }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border">
      <button type="button" onClick={onOpen} className="block w-full" aria-label="Ver idea en grande">
        <NailArt idea={idea} className="block w-full" />
      </button>
      <button
        type="button"
        onClick={onSave}
        aria-label={saved ? 'Quitar de guardadas' : 'Guardar idea'}
        aria-pressed={saved}
        className={'absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/85 shadow ' + (saved ? 'text-rose-600' : 'text-neutral-600')}
      >
        <Heart size={16} fill={saved ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}
