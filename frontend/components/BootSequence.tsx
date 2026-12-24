import { bootSequences } from "@/lib/content"
import styles from "./BootSequence.module.css"
import { Logo } from "./Logo"

/** Runs as the page is read, before React starts, so that the overlay never shows for longer than it should. */
const script = `(function() {
  var overlay = document.getElementById('boot-overlay');
  if (!overlay) return;
  var hide = function() { overlay.style.display = 'none'; };

  // localStorage can throw (private browsing, blocked storage); if anything
  // goes wrong the overlay must never be left covering the page.
  var hasSeenBoot = false;
  try { hasSeenBoot = !!localStorage.getItem('phew-blue-boot-seen'); } catch (e) {}

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (hasSeenBoot || reducedMotion) {
    hide();
    return;
  }

  try { localStorage.setItem('phew-blue-boot-seen', 'true'); } catch (e) {}

  var variants = document.querySelectorAll('.boot-variant');
  if (!variants.length) {
    hide();
    return;
  }
  var pick = Math.floor(Math.random() * variants.length);
  variants[pick].style.display = 'block';

  // First-time visitors sat through the full 3.2s with no way out. Any click,
  // Escape or Enter now dismisses it early. dismiss() is idempotent and tears
  // down its own listeners so the timeout firing afterwards is harmless.
  var dismissed = false;
  var dismiss = function() {
    if (dismissed) return;
    dismissed = true;
    document.removeEventListener('keydown', onKey);
    overlay.removeEventListener('click', dismiss);
    overlay.style.opacity = '0';
    overlay.style.transition = 'opacity 0.6s ease';
    setTimeout(hide, 600);
  };
  var onKey = function(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') dismiss();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', dismiss);
  overlay.style.cursor = 'pointer';

  setTimeout(dismiss, 3200);
})();`

/** A start-up check that covers the page on a first visit. Switched off: see app/page.tsx. */
export function BootSequence() {
  return (
    <>
      <noscript>
        {/* Without JS nothing ever hides the overlay — don't show it at all. */}
        <style>{"#boot-overlay { display: none; }"}</style>
      </noscript>

      {/* The script changes these elements' styles before React sees them. */}
      <div id="boot-overlay" className={styles.overlay} aria-hidden="true" suppressHydrationWarning>
        {bootSequences().map(({ id, data }) => (
          <div key={id} className="boot-variant" data-variant={id} style={{ display: "none" }} suppressHydrationWarning>
            <div className={styles.terminal}>
              {data.lines.map((line, i) => (
                <div key={i} className={styles.line} style={{ animationDelay: `${i * 180}ms` }}>
                  {line.type === "separator" && <span className={styles.sep}>────────────────────────────────</span>}
                  {line.type === "header" && <span className={styles.header}>{line.text}</span>}
                  {line.type === "line" && <span className={styles.text}>{line.text}</span>}
                  {line.type === "warn" && <span className={styles.warn}>{line.text}</span>}
                  {line.type === "ok" && (
                    <span className={styles.okRow}>
                      <span className={styles.text}>{line.label}</span>
                      <span className={styles.okValue}>{line.value}</span>
                    </span>
                  )}
                </div>
              ))}
              <div className={styles.logo} style={{ animationDelay: `${data.lines.length * 180 + 200}ms` }}><Logo /></div>
            </div>
          </div>
        ))}
      </div>

      <script dangerouslySetInnerHTML={{ __html: script }} />
    </>
  )
}
