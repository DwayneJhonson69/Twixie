import { useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { config } from "@/lib/config";

interface TermsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function TermsDialog({ open, onClose }: TermsDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="terms-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="terms-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-dialog-title"
      >
        <div className="terms-dialog-header">
          <h2 id="terms-dialog-title">Terms and Conditions</h2>
          <Button variant="ghost" size="icon-sm" aria-label="Close Terms and Conditions" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>

        <div className="terms-dialog-body">
          <section>
            <h3>1. Pro &amp; Pro Ultra Access</h3>
            <p>
              <strong>Twixie Pro</strong> unlocks the interactive Spine animation viewer with a one-time{" "}
              {config.proPriceLabel} USD payment via Ko-fi (
              <a href={config.kofiUrl} target="_blank" rel="noopener noreferrer">{config.kofiUrl}</a>).{" "}
              <strong>Twixie Pro Ultra</strong> ({config.proUltraPriceLabel} USD recurring membership via{" "}
              <a href={config.kofiUltraUrl} target="_blank" rel="noopener noreferrer">{config.kofiUltraUrl}</a>)
              includes everything in Pro plus Spine Studio PNG/WebM/Sprite Sheet capture, Spine Package &amp; batch
              exporters, Multi-Bundle Diff &amp; Analytics, 3D GLB export &amp; studio shading, and Texture channel
              inspection. You must create and sign in to an account before paying so access can be linked to your
              account metadata.
            </p>
          </section>

          <section>
            <h3>2. Activation Time &amp; Subscriptions</h3>
            <p>
              Access is not guaranteed to be instant and may take some time to activate after your payment is completed
              while your account status is updated. You can use the Refresh access button once your payment has been
              processed. Pro Ultra monthly memberships are billed and managed through Ko-fi and can be cancelled
              anytime via your Ko-fi account.
            </p>
          </section>

          <section>
            <h3>3. Service Availability and No Liability</h3>
            <p>
              Twixie, Twixie Pro, and Twixie Pro Ultra are provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
              basis. The operator reserves the right to modify, suspend, discontinue, or turn off the service or any
              feature at any time without prior notice. The operator has no obligation or liability to keep Twixie, its
              hosting, or any paid feature running forever or with uninterrupted availability, and makes no warranties of
              any kind, express or implied, to the maximum extent permitted by law.
            </p>
          </section>

          <section>
            <h3>4. Local Files and Third-Party Terms</h3>
            <p>
              Unity AssetBundle files are processed locally in your browser and are not uploaded. You are responsible
              for ensuring you have the legal right to inspect any files you open, and for complying with the separate
              Spine Runtimes License and Ko-fi&apos;s payment terms.
            </p>
          </section>
        </div>

        <div className="terms-dialog-footer">
          <Button size="sm" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}
