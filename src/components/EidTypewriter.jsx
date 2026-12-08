import { useEffect, useState } from "react";
import "./EidTypewriter.css";

const WORDS = ["MitID", "Svensk BankID", "Norsk BankID"];

const FIRST_HOLD_MS = 4500; // time "MitID" stays before the first erase
// Time a fully typed word stays. It grows after every transition, so the
// longer the visitor stays, the calmer the headline gets.
const HOLD_MS = 5000;
const HOLD_GROWTH = 1.6;
const MAX_HOLD_MS = 90_000;
const ERASE_MS = 55; // per character
const TYPE_MS = 85; // per character (plus a little jitter)
const GAP_MS = 380; // empty pause between erasing and typing

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Hero headline ending: "<eID> signatures." where <eID> is erased and
 * retyped (MitID → Svensk BankID → Norsk BankID → …).
 *
 * - First paint shows "MitID" statically (no layout work before the
 *   animation starts).
 * - An invisible copy of the longest line reserves the space, so the
 *   changing word never shifts the page (no CLS).
 * - Screen readers get one stable sentence; with prefers-reduced-motion the
 *   word does not animate.
 */
export default function EidTypewriter({ suffix = " signatures." }) {
  const [text, setText] = useState(WORDS[0]);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;

    async function run() {
      await sleep(FIRST_HOLD_MS);
      let index = 0;
      let hold = HOLD_MS;

      while (!cancelled) {
        const current = Array.from(WORDS[index]);
        const next = Array.from(WORDS[(index + 1) % WORDS.length]);
        setTyping(true);

        for (let n = current.length - 1; n >= 0 && !cancelled; n--) {
          setText(current.slice(0, n).join(""));
          await sleep(ERASE_MS);
        }

        await sleep(GAP_MS);

        for (let n = 1; n <= next.length && !cancelled; n++) {
          setText(next.slice(0, n).join(""));
          await sleep(TYPE_MS + Math.random() * 60);
        }

        setTyping(false);
        index = (index + 1) % WORDS.length;
        await sleep(hold);
        hold = Math.min(hold * HOLD_GROWTH, MAX_HOLD_MS);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  const longest = WORDS.reduce((a, b) => (b.length > a.length ? b : a));

  return (
    <span className="eid-typewriter">
      <span className="eid-typewriter-sr">
        MitID, Swedish BankID and Norwegian BankID{suffix}
      </span>

      {/* Reserves the size of the longest variant. */}
      <span className="eid-typewriter-ghost" aria-hidden="true">
        {longest}
        <span className="eid-typewriter-caret" />
        {suffix}
      </span>

      <span className="eid-typewriter-live" aria-hidden="true">
        <span className="eid-typewriter-word">{text}</span>
        <span
          className={`eid-typewriter-caret${typing ? " is-typing" : ""}`}
        />
        {suffix}
      </span>
    </span>
  );
}
