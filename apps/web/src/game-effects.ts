import type { Card } from "./types";
import { cardArt } from "./card-art";

const clips = {
  "game-open": "swadikha.mp3",
  card: "turnother-card1.mp3",
  skip: "block-card.mp3",
  reverse: "reverse-fart-2.mp3",
  "draw-two": "wild-yeah-boy.mp3",
  wait: "2-3secwait.mp3",
  "wait-alt": "wait-alt.mp3",
  "plus-four": "plus-four.mp3",
  large: "10+cards.mp3",
  uno: "unohit-maleuno.mp3",
  catch: "caught.mp3",
  win: "gameover.mp3",
} as const;

type Clip = keyof typeof clips;
const patterns = {
  "turn-mine": [[660, .1, 0], [880, .16, .1]],
  "wild-four": [[196, .07, 0], [262, .07, .07], [330, .15, .14]],
  error: [[180, .08, 0], [130, .16, .08]],
} as const;
export type GameSound = Clip | keyof typeof patterns | "draw";

let context: AudioContext | null = null;
let enabled = localStorage.getItem("unobash-sound") !== "off";
const buffers = new Map<Clip, Promise<AudioBuffer>>();
const playing = new Set<AudioBufferSourceNode>();
let generation = 0;

function loadClip(ctx: AudioContext, key: Clip) {
  const cached = buffers.get(key);
  if (cached) return cached;
  const request = fetch("/sounds/" + clips[key])
    .then(response => {
      if (!response.ok) throw new Error("Sound unavailable");
      return response.arrayBuffer();
    })
    .then(bytes => ctx.decodeAudioData(bytes));
  buffers.set(key, request);
  void request.catch(() => buffers.delete(key));
  return request;
}

export function stopGameClips() {
  generation++;
  for (const source of playing) source.stop();
  playing.clear();
}

function playClip(ctx: AudioContext, key: Clip) {
  const current = generation;
  void loadClip(ctx, key).then(buffer => {
    if (!enabled || generation !== current || ctx.state !== "running") return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = key === "card" ? .45 : .8;
    source.connect(gain).connect(ctx.destination);
    source.onended = () => playing.delete(source);
    playing.add(source);
    source.start();
  }).catch(() => undefined);
}

function audio(): AudioContext | null {
  if (!enabled || !window.AudioContext) return null;
  if (!context || context.state === 'closed') context = new AudioContext();
  return context;
}

export async function unlockGameAudio(): Promise<void> {
  const ctx = audio();
  if (ctx && ctx.state !== "running") await ctx.resume().catch(() => undefined);
}

export function gameSoundEnabled(): boolean { return enabled; }

export async function setGameSoundEnabled(next: boolean): Promise<void> {
  enabled = next;
  localStorage.setItem("unobash-sound", next ? "on" : "off");
  if (next) await unlockGameAudio();
  else stopGameClips();
}

export function playGameSound(effect: GameSound): void {
  const ctx = audio();
  if (!ctx || ctx.state !== "running") return;
  if (effect === "draw") return paper(ctx, true);
  if (!(effect in patterns)) return playClip(ctx, effect as Clip);
  const now = ctx.currentTime;
  for (const [frequency, duration, delay] of patterns[effect as keyof typeof patterns]) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, now + delay);
    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.exponentialRampToValueAtTime(.045, now + delay + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, now + delay + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + duration + .03);
  }
}

// A filtered paper scrape followed by a low, short table tap.
function paper(ctx: AudioContext, slide: boolean) {
  const duration = slide ? .14 : .08;
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    samples[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * t) * (slide ? .15 : .24);
  }
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = slide ? 4100 : 2400;
  filter.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + duration);
  source.connect(filter).connect(ctx.destination);
  source.start();
  const tap = ctx.createOscillator();
  const volume = ctx.createGain();
  tap.frequency.value = 245;
  tap.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + .07);
  volume.gain.value = slide ? .025 : .11;
  volume.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .08);
  tap.connect(volume).connect(ctx.destination);
  tap.start();
  tap.stop(ctx.currentTime + .09);
}

export function soundForCard(card?: Partial<Card> | null): GameSound {
  if (card?.kind === "SKIP") return "skip";
  if (card?.kind === "REVERSE") return "reverse";
  if (card?.kind === "DRAW_TWO") return "draw-two";
  if (card?.kind === "WILD_DRAW_FOUR") return "plus-four";
  return "card";
}

export const CARD_FLIGHT_MS = 480;

export function animateCardTransfer(from: Element | null, to: Element | null, card?: Partial<Card> | null, count = 1, origin?: DOMRect, gapMs = 120): void {
  if (!from || !to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const source = origin ?? from.getBoundingClientRect();
  const target = to.getBoundingClientRect();
  if (!source.width || !target.width) return;
  for (let index = 0; index < count; index += 1) {
    window.setTimeout(() => {
      if (!to.isConnected) return;
      if (!card && index > 0) playGameSound("draw");
      const flying = document.createElement("div");
      flying.className = `game-flying-card ${(card?.color ?? (card ? "wild" : "back")).toLowerCase()}`;
      flying.setAttribute("aria-hidden", "true");
      const art = card && cardArt(card);
      if (art) {
        const image = new Image();
        image.src = art;
        flying.appendChild(image);
      } else {
        flying.textContent = cardLabel(card);
      }
      flying.style.left = `${source.left + source.width / 2 - 26}px`;
      flying.style.top = `${source.top + source.height / 2 - 39}px`;
      document.body.appendChild(flying);
      const dx = target.left + target.width / 2 - (source.left + source.width / 2);
      const dy = target.top + target.height / 2 - (source.top + source.height / 2);
      flying.animate([
        { transform: "translate3d(0,0,0) scale(.95) rotate(-10deg)", opacity: .9 },
        { transform: `translate3d(${dx * .48}px,${dy * .48 - 55}px,0) scale(1.12) rotate(5deg)`, opacity: 1, offset: .48 },
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${card ? target.width / 52 : .62}) rotate(-3deg)`, opacity: .8 },
      ], { duration: CARD_FLIGHT_MS, easing: "cubic-bezier(.32,.15,.35,1)" }).finished.finally(() => flying.remove());
    }, index * Math.min(gapMs, 850 / count));
  }
}

export function animateCardImpact(card: Partial<Card> | undefined, activeColor: string, reverse: boolean): void {
  if (!card || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const kind = (card.kind ?? "NUMBER").toLowerCase().replaceAll("_", "-");
  const pile = document.querySelector(".display-card");
  if (!pile) return;
  const rect = pile.getBoundingClientRect();
  pile.animate([{ scale: "1.12" }, { scale: ".96" }, { scale: "1" }], { duration: 230 });
  const impact = document.createElement("div");
  impact.className = `game-card-impact game-card-impact--${kind} ${(card.color ?? "wild").toLowerCase()}`;
  impact.style.left = rect.left + rect.width / 2 + "px";
  impact.style.top = rect.top + rect.height / 2 + "px";
  impact.style.setProperty("--spin", reverse ? "-310deg" : "310deg");
  impact.style.setProperty("--accent", "var(--ink-" + activeColor.toLowerCase() + ", white)");
  impact.setAttribute("aria-hidden", "true");
  const burst = document.createElement("span");
  burst.className = "game-card-impact__burst";
  const label = document.createElement("strong");
  label.textContent = impactLabel(card);
  impact.append(burst);
  if (card.kind !== "NUMBER") impact.append(label);
  document.body.appendChild(impact);
  window.setTimeout(() => impact.remove(), 750);
}

export function animateGameCall(label: "UNO!" | "CATCH!"): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const call = document.createElement("div");
  call.className = `game-call-impact ${label === "CATCH!" ? "is-catch" : "is-uno"}`;
  call.textContent = label === "CATCH!" ? "CATCH! +4" : label;
  call.setAttribute("aria-hidden", "true");
  document.body.appendChild(call);
  window.setTimeout(() => call.remove(), 1050);
}

export function animatePenaltyTarget(target: Element | null, count: number): void {
  if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  target.animate([
    { transform: "translateX(0)", filter: "brightness(1)" },
    { transform: "translateX(-8px)", filter: "brightness(1.5)", offset: .25 },
    { transform: "translateX(8px)", filter: "brightness(1.2)", offset: .55 },
    { transform: "translateX(0)", filter: "brightness(1)" },
  ], { duration: 360 + Math.min(count, 6) * 45, easing: "ease-out" });
}

export function celebrateWinner(): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let index = 0; index < 42; index += 1) {
    const piece = document.createElement("i");
    piece.className = "game-confetti";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = ["#ffcf20", "#ff334f", "#1bc8ff", "#37d67a"][index % 4]!;
    piece.style.animationDelay = `${Math.random() * .35}s`;
    piece.style.setProperty("--drift", `${Math.round(Math.random() * 180 - 90)}px`);
    document.body.appendChild(piece);
    window.setTimeout(() => piece.remove(), 2600);
  }
  navigator.vibrate?.([80, 40, 80, 40, 180]);
}

export function gameVibrate(pattern: number | number[]): void { navigator.vibrate?.(pattern); }

function cardLabel(card?: Partial<Card> | null): string {
  if (!card) return "UNO";
  if (card.kind === "NUMBER") return String(card.value ?? "");
  if (card.kind === "DRAW_TWO") return "+2";
  if (card.kind === "WILD_DRAW_FOUR") return "+4";
  if (card.kind === "REVERSE") return "↻";
  if (card.kind === "SKIP") return "⊘";
  return "W";
}

function impactLabel(card: Partial<Card>): string {
  if (card.kind === "NUMBER") return String(card.value ?? "");
  if (card.kind === "DRAW_TWO") return "+2";
  if (card.kind === "WILD_DRAW_FOUR") return "+4";
  if (card.kind === "REVERSE") return "↻";
  if (card.kind === "SKIP") return "⊘";
  return "WILD";
}
