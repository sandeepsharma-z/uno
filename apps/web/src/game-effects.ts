import type { Card } from "./types";

export type GameSound =
  | "game-open" | "turn-mine" | "turn-other" | "card" | "draw"
  | "skip" | "reverse" | "draw-two" | "wild" | "wild-four"
  | "uno" | "catch" | "win" | "error";

let context: AudioContext | null = null;
let enabled = localStorage.getItem("unobash-sound") !== "off";

const patterns: Record<GameSound, Array<[number, number, number, OscillatorType]>> = {
  "game-open": [[392, .08, 0, "triangle"], [523, .1, .08, "triangle"], [659, .16, .18, "triangle"]],
  "turn-mine": [[660, .1, 0, "triangle"], [880, .16, .1, "triangle"]],
  "turn-other": [[392, .08, 0, "sine"], [330, .12, .08, "sine"]],
  card: [[240, .045, 0, "triangle"], [320, .05, .035, "triangle"]],
  draw: [[180, .055, 0, "sine"], [135, .08, .05, "sine"]],
  skip: [[740, .06, 0, "square"], [370, .14, .06, "square"]],
  reverse: [[330, .06, 0, "sawtooth"], [440, .06, .06, "sawtooth"], [330, .1, .12, "sawtooth"]],
  "draw-two": [[220, .08, 0, "square"], [294, .13, .08, "square"]],
  wild: [[440, .055, 0, "sine"], [660, .07, .055, "sine"], [880, .13, .125, "sine"]],
  "wild-four": [[196, .07, 0, "square"], [262, .07, .07, "square"], [330, .15, .14, "square"]],
  uno: [[784, .07, 0, "triangle"], [1047, .14, .07, "triangle"]],
  catch: [[247, .07, 0, "sawtooth"], [165, .18, .07, "sawtooth"]],
  win: [[523, .09, 0, "triangle"], [659, .09, .09, "triangle"], [784, .12, .18, "triangle"], [1047, .28, .3, "triangle"]],
  error: [[180, .08, 0, "square"], [130, .16, .08, "square"]],
};

function audio(): AudioContext | null {
  if (!enabled) return null;
  context ??= new AudioContext();
  return context;
}

export async function unlockGameAudio(): Promise<void> {
  const ctx = audio();
  if (ctx?.state === "suspended") await ctx.resume().catch(() => undefined);
}

export function gameSoundEnabled(): boolean { return enabled; }

export async function setGameSoundEnabled(next: boolean): Promise<void> {
  enabled = next;
  localStorage.setItem("unobash-sound", next ? "on" : "off");
  if (next) await unlockGameAudio();
}

export function playGameSound(effect: GameSound): void {
  const ctx = audio();
  if (!ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  for (const [frequency, duration, delay, type] of patterns[effect]) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now + delay);
    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.exponentialRampToValueAtTime(effect === "win" ? .075 : .045, now + delay + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, now + delay + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + duration + .03);
  }
}

export function soundForCard(card?: Partial<Card> | null): GameSound {
  if (card?.kind === "SKIP") return "skip";
  if (card?.kind === "REVERSE") return "reverse";
  if (card?.kind === "DRAW_TWO") return "draw-two";
  if (card?.kind === "WILD_DRAW_FOUR") return "wild-four";
  if (card?.kind === "WILD") return "wild";
  return "card";
}

export function animateCardTransfer(from: Element | null, to: Element | null, card?: Partial<Card> | null, count = 1): void {
  if (!from || !to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const source = from.getBoundingClientRect();
  const target = to.getBoundingClientRect();
  if (!source.width || !target.width) return;
  for (let index = 0; index < Math.min(count, 6); index += 1) {
    window.setTimeout(() => {
      const flying = document.createElement("div");
      flying.className = `game-flying-card ${(card?.color ?? "back").toLowerCase()}`;
      flying.textContent = cardLabel(card);
      flying.style.left = `${source.left + source.width / 2 - 26}px`;
      flying.style.top = `${source.top + source.height / 2 - 39}px`;
      document.body.appendChild(flying);
      const dx = target.left + target.width / 2 - (source.left + source.width / 2);
      const dy = target.top + target.height / 2 - (source.top + source.height / 2);
      flying.animate([
        { transform: "translate3d(0,0,0) scale(.75) rotate(-10deg)", opacity: .2 },
        { transform: `translate3d(${dx * .48}px,${dy * .48 - 55}px,0) scale(1.12) rotate(5deg)`, opacity: 1, offset: .48 },
        { transform: `translate3d(${dx}px,${dy}px,0) scale(.82) rotate(12deg)`, opacity: .05 },
      ], { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" }).finished.finally(() => flying.remove());
    }, index * 90);
  }
}

export function animateCardImpact(card?: Partial<Card> | null): void {
  if (!card || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const kind = (card.kind ?? "NUMBER").toLowerCase().replaceAll("_", "-");
  const impact = document.createElement("div");
  impact.className = `game-card-impact game-card-impact--${kind} ${(card.color ?? "wild").toLowerCase()}`;
  impact.setAttribute("aria-hidden", "true");
  const burst = document.createElement("span");
  burst.className = "game-card-impact__burst";
  const label = document.createElement("strong");
  label.textContent = impactLabel(card);
  impact.append(burst, label);
  document.body.appendChild(impact);
  document.documentElement.dataset.lastCardEffect = kind;
  window.setTimeout(() => impact.remove(), 1250);
}

export function animateGameCall(label: "UNO!" | "CATCH!"): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const call = document.createElement("div");
  call.className = `game-call-impact ${label === "CATCH!" ? "is-catch" : "is-uno"}`;
  call.textContent = label;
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
