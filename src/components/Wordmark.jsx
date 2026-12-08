import "@fontsource/comfortaa/latin-700.css";
import "./Wordmark.css";

// Text logo: "eida" in deep green, "sign" in a lighter green.
export default function Wordmark({ className = "" }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label="eidasign">
      <span aria-hidden="true">eida</span>
      <span className="wordmark-sign" aria-hidden="true">sign</span>
    </span>
  );
}
