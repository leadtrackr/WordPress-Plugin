import { Button } from "./ui/button";

/**
 * What the site reported when the page loaded: times in Unix seconds, counts
 * and a failure code. Never anything about a lead itself.
 */
export interface DeliveryStatus {
  now: number;
  lastSuccessAt: number;
  lastFailureAt: number;
  lastFailureCode: string;
  sentLast7Days: number;
  droppedLast7Days?: number;
  queued: number;
  nextAttemptAt: number;
}

type Tone = "good" | "attention" | "problem" | "neutral";

interface StatusView {
  tone: Tone;
  title: string;
  text: string;
  action?: "choose-forms";
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "12 minutes ago", measured on the site's own clock so a wrong browser clock cannot skew it. */
export function timeAgo(seconds: number): string {
  if (seconds < 60) return "less than a minute ago";
  if (seconds < 3600) return `${plural(Math.floor(seconds / 60), "minute")} ago`;
  if (seconds < 86400) return `${plural(Math.floor(seconds / 3600), "hour")} ago`;
  return `${plural(Math.floor(seconds / 86400), "day")} ago`;
}

/**
 * What LeadTrackr means with each answer that a retry cannot fix. A 400 is left
 * out on purpose: it is the answer to one submission without any contact
 * details, which says nothing about the connection.
 */
const REFUSALS: Record<string, string> = {
  http_401:
    "LeadTrackr did not accept the API token. Check the token below and save it again. The next lead shows whether it works.",
  http_403:
    "The LeadTrackr project has no active subscription. Open your LeadTrackr dashboard and check the billing of this project.",
  http_404:
    "LeadTrackr does not know this Project ID, or the project is switched off. Check the Project ID below.",
};

/**
 * The one thing to tell the site owner, most urgent first: a lead that was
 * refused needs them, and leads that are waiting do not. A site that sent leads
 * this week is working, whatever the form settings say. Only after that does it
 * matter that no form is tracked.
 */
export function statusView(
  status: DeliveryStatus,
  tracksForms: boolean,
  leadbotOn: boolean,
  hasFormPlugin: boolean
): StatusView {
  const refusal = REFUSALS[status.lastFailureCode];
  if (refusal && status.lastFailureAt > status.lastSuccessAt) {
    return { tone: "problem", title: "The last lead was not accepted", text: refusal };
  }

  if (status.queued > 0) {
    const one = status.queued === 1;
    const wait = status.nextAttemptAt - status.now;
    // Retries run on the site's scheduled tasks. When the next one is long
    // overdue those tasks are not running, and a promise of minutes is wrong.
    const when =
      wait < -15 * 60
        ? `${one ? "It is" : "They are"} sent again as soon as this site runs its scheduled tasks.`
        : `${one ? "It is" : "They are"} sent again automatically, ${
            wait < 90
              ? "within a few minutes"
              : wait < 3600
              ? `in about ${plural(Math.round(wait / 60), "minute")}`
              : `in about ${plural(Math.round(wait / 3600), "hour")}`
          }.`;
    return {
      tone: "attention",
      title: `${plural(status.queued, "lead")} waiting to be sent`,
      text: `LeadTrackr could not take ${one ? "it" : "them"} at that moment, so ${
        one ? "it is" : "they are"
      } kept on this site. ${when}`,
    };
  }

  if (status.sentLast7Days > 0) {
    return {
      tone: "good",
      title: "Leads are arriving",
      text: `Last lead sent ${timeAgo(status.now - status.lastSuccessAt)}.`,
    };
  }

  if (!tracksForms) {
    if (leadbotOn) {
      return {
        tone: "neutral",
        title: "The LeadBot is collecting leads",
        text: "LeadBot leads go straight to LeadTrackr and are not counted here. No form on this site is tracked yet.",
        action: hasFormPlugin ? "choose-forms" : undefined,
      };
    }
    return hasFormPlugin
      ? {
          tone: "attention",
          title: "No form is being tracked yet",
          text: "Choose which forms should create a lead in LeadTrackr.",
          action: "choose-forms",
        }
      : {
          tone: "attention",
          title: "No form is being tracked yet",
          text: "No supported form plugin is active on this site, so there is no form to track.",
        };
  }

  if (status.lastSuccessAt > 0) {
    return {
      tone: "neutral",
      title: "No lead in the last 7 days",
      text: `The last lead was sent ${timeAgo(
        status.now - status.lastSuccessAt
      )}. Fill in one of your forms to check that everything still works.`,
    };
  }

  return {
    tone: "neutral",
    title: "Waiting for the first lead",
    text: "This shows how your leads are doing, starting with the next one. Fill in one of your tracked forms to test it.",
  };
}

const TONES: Record<Tone, { dot: string; border: string }> = {
  good: { dot: "bg-primary_branding", border: "border-primary_branding/30" },
  attention: { dot: "bg-amber-500", border: "border-amber-500/40" },
  problem: { dot: "bg-destructive", border: "border-destructive/40" },
  neutral: { dot: "bg-muted-foreground", border: "border-border" },
};

export function StatusCard({
  status,
  tracksForms,
  leadbotOn,
  hasFormPlugin,
  onChooseForms,
}: {
  status: DeliveryStatus;
  tracksForms: boolean;
  leadbotOn: boolean;
  hasFormPlugin: boolean;
  onChooseForms: () => void;
}) {
  const view = statusView(status, tracksForms, leadbotOn, hasFormPlugin);
  const tone = TONES[view.tone];
  const dropped = status.droppedLast7Days ?? 0;

  return (
    <section
      className={`rounded-xl border bg-card p-5 shadow-sm mb-3 ${tone.border}`}
      aria-label="Lead delivery status"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold leading-none">{view.title}</h2>
            <p className="text-sm text-muted-foreground mt-1.5">{view.text}</p>
          </div>
        </div>
        {view.action === "choose-forms" && (
          <Button type="button" variant="outline" onClick={onChooseForms}>
            Choose forms
          </Button>
        )}
      </div>
      {(status.sentLast7Days > 0 || dropped > 0) && (
        <p className="text-sm text-muted-foreground mt-4 border-t pt-3">
          {status.sentLast7Days > 0 && (
            <>{plural(status.sentLast7Days, "lead")} sent by this site in the last 7 days.</>
          )}
          {dropped > 0 && (
            <>
              {" "}
              {plural(dropped, "lead")} could not be delivered after several tries.
            </>
          )}
        </p>
      )}
    </section>
  );
}
