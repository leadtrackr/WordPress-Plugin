import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import logoSvg from "./assets/logo.svg";
import { Input } from "./components/ui/input";
import { Button } from "./components/ui/button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "./components/ui/use-toast";
import {
  ToggleField,
  EmptyState,
  ExternalLink,
  Field,
  Section,
} from "./components/ui/section";
import { Switch } from "./components/ui/switch";
import { links } from "./links";
import { StatusCard, timeAgo, type DeliveryStatus } from "./components/status-card";

interface LeadTrackrForm {
  id: string;
  title?: string;
  sendToLeadTrackr?: boolean;
  customTitle?: string;
}

interface UtmParams {
  sourceParam: string;
  mediumParam: string;
  campaignParam: string;
  contentParam: string;
  termParam: string;
}

interface LeadBotSettings {
  enabled: boolean;
  companyName: string;
  agentName: string;
  agentPhoto: string;
  greeting: string;
  phone: string;
  whatsapp: string;
  launcher: boolean;
  teaser: boolean;
  whatsappInterceptor: boolean;
  whatsappPhoneQuestion: boolean;
  callTracking: boolean;
  position: "right" | "left";
  offsetBottom: number;
  offsetSide: number;
  language: "auto" | "nl" | "en";
  responseTimeText: string;
  themePrimary: string;
  themePrimaryHover: string;
  themeRadius: number;
}

interface BuilderData {
  enabled: boolean;
  forms: LeadTrackrForm[];
  trackAll: boolean;
}

declare global {
  interface Window {
    wpData: {
      apiUrl: string;
      nonce: string;
      projectId: string;
      apiTokenSet: boolean;
      apiTokenRequired: boolean;
      channelFlowEnabled: boolean;
      utmParams: UtmParams;
      gravityForms: BuilderData;
      cf7: BuilderData;
      elementor: BuilderData;
      wpforms: BuilderData;
      fluentForms: BuilderData;
      ninjaForms: BuilderData;
      formidable: BuilderData;
      forminator: BuilderData;
      sureforms: BuilderData;
      divi: {
        enabled: boolean;
        processContactForm: boolean;
      };
      status: DeliveryStatus;
      customForms?: { enabled: boolean; lastAt: number; lastName: string; lastSent: boolean };
      leadbot: LeadBotSettings;
      leadbotSrc: string;
      leadbotPreviewEndpoint: string;
    };
  }
}

/**
 * One definition per form builder, so the tab strip, the empty states and the
 * save calls all read from the same place instead of repeating the mapping.
 */
const BUILDERS = [
  { tab: "gravity-forms", label: "Gravity Forms", key: "gravityForms", initials: "GF", tint: "bg-orange-100 text-orange-800" },
  { tab: "contact-form-7", label: "Contact Form 7", key: "cf7", initials: "C7", tint: "bg-sky-100 text-sky-800" },
  { tab: "elementor", label: "Elementor", key: "elementor", initials: "El", tint: "bg-pink-100 text-pink-800" },
  { tab: "wpforms", label: "WPForms", key: "wpforms", initials: "WP", tint: "bg-amber-100 text-amber-800" },
  { tab: "fluent-forms", label: "Fluent Forms", key: "fluentForms", initials: "FF", tint: "bg-indigo-100 text-indigo-800" },
  { tab: "ninja-forms", label: "Ninja Forms", key: "ninjaForms", initials: "NF", tint: "bg-red-100 text-red-800" },
  { tab: "formidable", label: "Formidable", key: "formidable", initials: "Fo", tint: "bg-teal-100 text-teal-800" },
  { tab: "forminator", label: "Forminator", key: "forminator", initials: "Fm", tint: "bg-blue-100 text-blue-800" },
  { tab: "sureforms", label: "SureForms", key: "sureforms", initials: "SF", tint: "bg-violet-100 text-violet-800" },
] as const;

const DIVI_TINT = "bg-purple-100 text-purple-800";

/** The line of code a developer adds for a form no supported plugin made. */
const CUSTOM_FORM_SNIPPET =
  "do_action('leadtrackr_track_form', 'Whitepaper download', array(\n    'name'  => $name,\n    'email' => $email,\n));";

/** Initials on a tinted square: a recognisable mark without shipping another company's logo. */
function Mark({ initials, tint, size = "sm" }: { initials: string; tint: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={
        "inline-flex shrink-0 items-center justify-center rounded font-semibold " +
        (size === "md" ? "h-7 w-7 text-xs " : "h-5 w-5 text-[10px] ") +
        tint
      }
    >
      {initials}
    </span>
  );
}

const NAV_ITEM =
  "w-full justify-start gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-foreground hover:bg-muted data-[state=active]:bg-muted data-[state=active]:shadow-none";

function NavGroup({ children }: { children: React.ReactNode }) {
  return <p className="mb-1 mt-4 px-2.5 text-xs font-medium text-muted-foreground first:mt-0">{children}</p>;
}

const DEFAULT_UTM: UtmParams = {
  sourceParam: "utm_source",
  mediumParam: "utm_medium",
  campaignParam: "utm_campaign",
  contentParam: "utm_content",
  termParam: "utm_term",
};

const UTM_FIELDS: Array<{ key: keyof UtmParams; label: string }> = [
  { key: "sourceParam", label: "Source parameter" },
  { key: "mediumParam", label: "Medium parameter" },
  { key: "campaignParam", label: "Campaign parameter" },
  { key: "contentParam", label: "Content parameter" },
  { key: "termParam", label: "Term parameter" },
];

/**
 * WordPress has more than one way of handing a boolean to JavaScript, and a
 * "1" where a true was expected is enough to make the page believe it has
 * unsaved changes. Everything from wpData goes through here first.
 */
function bool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function builderOf(tab: string) {
  return BUILDERS.find((b) => b.tab === tab);
}

function isBuilderEnabled(tab: string): boolean {
  if (tab === "divi") return window.wpData.divi.enabled;
  const builder = builderOf(tab);
  return builder ? Boolean(window.wpData[builder.key]?.enabled) : true;
}

function App() {
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [projectId, setProjectId] = useState<string>("");
  const [apiToken, setApiToken] = useState<string>("");
  const [apiTokenSet, setApiTokenSet] = useState<boolean>(bool(window.wpData.apiTokenSet));
  const [channelFlowEnabled, setChannelFlowEnabled] = useState<boolean>(
    bool(window.wpData.channelFlowEnabled)
  );
  const [utmParams, setUtmParams] = useState<UtmParams>(window.wpData.utmParams ?? DEFAULT_UTM);
  const [showCustomUtm, setShowCustomUtm] = useState<boolean>(false);
  const normaliseLeadbot = (raw: LeadBotSettings): LeadBotSettings => ({
    ...raw,
    enabled: bool(raw.enabled),
    launcher: bool(raw.launcher),
    teaser: bool(raw.teaser),
    whatsappInterceptor: bool(raw.whatsappInterceptor),
    whatsappPhoneQuestion: bool(raw.whatsappPhoneQuestion),
    callTracking: bool(raw.callTracking),
    offsetBottom: Number(raw.offsetBottom),
    offsetSide: Number(raw.offsetSide),
    themeRadius: Number(raw.themeRadius),
  });
  const [leadbot, setLeadbot] = useState<LeadBotSettings>(() =>
    normaliseLeadbot(window.wpData.leadbot)
  );
  const [loading, setLoading] = useState<boolean>(false);
  // Snapshots of what is actually persisted, so the page can tell the admin
  // there is something left to save instead of quietly losing their edits.
  const [savedGeneral, setSavedGeneral] = useState(() => ({
    projectId: window.wpData.projectId || "",
    channelFlowEnabled: bool(window.wpData.channelFlowEnabled),
    utmParams: window.wpData.utmParams ?? DEFAULT_UTM,
  }));
  const [savedLeadbot, setSavedLeadbot] = useState<LeadBotSettings>(() =>
    normaliseLeadbot(window.wpData.leadbot)
  );
  const [formsDirty, setFormsDirty] = useState(false);
  // window.wpData is the state of things when the page was rendered; it never
  // changes again. Keeping the builder data here instead means switching tabs
  // shows what was just saved rather than resetting to that snapshot.
  // A key can be missing for a moment right after an update, while the server
  // still runs the previous version's PHP. An inactive, empty builder keeps the
  // page standing until it catches up.
  const [builderData, setBuilderData] = useState<Record<string, BuilderData>>(() => ({
    ...Object.fromEntries(
      BUILDERS.map((builder) => [builder.key, { enabled: false, forms: [], trackAll: false }])
    ),
    ...Object.fromEntries(
      BUILDERS.filter((builder) => window.wpData[builder.key]).map((builder) => [
        builder.key,
        window.wpData[builder.key],
      ])
    ),
  }));
  // On unless the site owner switched it off, also when the server has not
  // said anything about it yet.
  const [customEnabled, setCustomEnabled] = useState<boolean>(
    window.wpData.customForms ? bool(window.wpData.customForms.enabled) : true
  );
  const [savedCustomEnabled, setSavedCustomEnabled] = useState<boolean>(customEnabled);
  const [forms, setForms] = useState<LeadTrackrForm[]>([]);
  const [trackAll, setTrackAll] = useState<boolean>(false);
  const [diviProcessContactForm, setDiviProcessContactForm] = useState<boolean>(
    window.wpData.divi.processContactForm
  );

  useEffect(() => {
    if (typeof window.wpData === "undefined") {
      console.error("wpData is not defined");
      return;
    }
    if (window.wpData.projectId) {
      setProjectId(window.wpData.projectId);
    }
  }, []);

  useEffect(() => {
    const params = window.wpData.utmParams;
    if (
      params &&
      UTM_FIELDS.some(({ key }) => params[key] !== DEFAULT_UTM[key])
    ) {
      setShowCustomUtm(true);
    }
  }, []);

  useEffect(() => {
    const builder = builderOf(activeTab);
    if (builder) {
      setForms(builderData[builder.key].forms);
      setTrackAll(builderData[builder.key].trackAll);
    }
    if (activeTab === "divi") {
      setForms([]);
    }
    setFormsDirty(false);
  }, [activeTab, builderData]);

  // The LeadBot posts client-side and only needs a project. The connection as a
  // whole is not complete until the token is there too.
  const hasProject = Boolean(projectId);
  // Sites that upgraded into this version keep working without a token; only
  // new installs must supply one.
  const tokenRequired = bool(window.wpData.apiTokenRequired);
  const connected = hasProject && (apiTokenSet || !tokenRequired);

  // For the status card: does a form on this site create a lead? Read from
  // what is saved, not from a tab that is still being edited.
  const activeBuilders = BUILDERS.filter((builder) => builderData[builder.key]?.enabled);
  const tracksForms =
    activeBuilders.some(
      (builder) =>
        builderData[builder.key].trackAll ||
        builderData[builder.key].forms.some((form) => form.sendToLeadTrackr)
    ) ||
    (window.wpData.divi.enabled && bool(window.wpData.divi.processContactForm));

  /** What the menu and the overview say about one builder: "All", "2 of 5" or "Off". */
  const builderStatus = (key: (typeof BUILDERS)[number]["key"]) => {
    const data = builderData[key];
    const chosen = data.forms.filter((form) => form.sendToLeadTrackr).length;
    if (data.trackAll) return { short: "All", long: "Every form is tracked", on: true };
    if (chosen > 0) {
      return {
        short: `${chosen} of ${data.forms.length}`,
        long: `${chosen} of ${data.forms.length} forms tracked`,
        on: true,
      };
    }
    return { short: "Off", long: "No form tracked yet", on: false };
  };
  const inactiveLabels = [
    ...BUILDERS.filter((builder) => !builderData[builder.key]?.enabled).map((builder) => builder.label),
    ...(window.wpData.divi.enabled ? [] : ["Divi"]),
  ];
  const diviOn = bool(window.wpData.divi.processContactForm);

  const discardChanges = () => {
    if (activeTab === "custom") {
      setCustomEnabled(savedCustomEnabled);
      return;
    }
    if (activeTab === "leadbot") {
      setLeadbot(savedLeadbot);
      return;
    }
    if (activeTab === "general") {
      setProjectId(savedGeneral.projectId);
      setChannelFlowEnabled(savedGeneral.channelFlowEnabled);
      setUtmParams(savedGeneral.utmParams);
      setApiToken("");
      return;
    }
    window.location.reload();
  };

  const generalDirty =
    JSON.stringify({ projectId, channelFlowEnabled, utmParams }) !== JSON.stringify(savedGeneral) ||
    apiToken !== "";
  const leadbotDirty = JSON.stringify(leadbot) !== JSON.stringify(savedLeadbot);
  const dirty =
    activeTab === "general"
      ? generalDirty
      : activeTab === "leadbot"
      ? leadbotDirty
      : activeTab === "custom"
      ? customEnabled !== savedCustomEnabled
      : activeTab === "overview"
      ? false
      : connected && formsDirty;

  // Closing or reloading with unsaved changes now costs a browser confirm
  // rather than the edits silently disappearing.
  // Set just before a reload the page triggers itself, so the visitor is not
  // asked to confirm leaving a page that is deliberately reloading.
  const reloadingOnPurpose = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (reloadingOnPurpose.current) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // The LeadBot boots once per document and guards against a second boot, so a
  // live preview needs a fresh document per change — hence an iframe that is
  // rewritten instead of a component that re-renders. Debounced so typing does
  // not reload it on every keystroke.
  const [previewOf, setPreviewOf] = useState<LeadBotSettings>(leadbot);
  // The example on the LeadBot page while it is switched off. It loads the
  // real script, so it only does that once the site owner asks for it.
  const [showLeadbotExample, setShowLeadbotExample] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setPreviewOf(leadbot), 400);
    return () => clearTimeout(timer);
  }, [leadbot]);

  const previewDoc = useMemo(() => {
    const config: Record<string, unknown> = {
      projectId: projectId || "preview",
      // Never the real API: submitting the preview form must not create a lead.
      endpoint: window.wpData.leadbotPreviewEndpoint,
    };
    const copy = (key: keyof LeadBotSettings, as = key as string) => {
      const value = previewOf[key];
      if (value !== "" && value !== undefined) config[as] = value;
    };
    (["companyName", "agentName", "agentPhoto", "greeting", "phone", "whatsapp"] as const).forEach(
      (key) => copy(key)
    );
    config.launcher = previewOf.launcher;
    config.teaser = previewOf.teaser;
    config.whatsappPhoneQuestion = previewOf.whatsappPhoneQuestion;
    config.position = previewOf.position;
    config.offset = { bottom: previewOf.offsetBottom, side: previewOf.offsetSide };
    if (previewOf.language !== "auto") config.language = previewOf.language;
    if (previewOf.responseTimeText) config.responseTimeText = previewOf.responseTimeText;
    const theme: Record<string, unknown> = { radius: previewOf.themeRadius };
    if (previewOf.themePrimary) theme.primary = previewOf.themePrimary;
    if (previewOf.themePrimaryHover) theme.primaryHover = previewOf.themePrimaryHover;
    config.theme = theme;

    return `<!doctype html><html lang="${previewOf.language === "auto" ? "nl" : previewOf.language}">
<head><meta charset="utf-8"><style>
html,body{height:100%;margin:0;background:#f0f0f1;font-family:system-ui,sans-serif}
.hint{padding:16px 20px;color:#8c8f94;font-size:12px;line-height:1.6}
</style></head>
<body><p class="hint">Preview — this is a sandbox. Anything you submit here is discarded.</p>
<script>window.ltLeadBotConfig=${JSON.stringify(config)};<\/script>
<script src="${window.wpData.leadbotSrc}" async><\/script>
</body></html>`;
  }, [previewOf, projectId]);

  const notify = (ok: boolean, what: string) =>
    toast(
      ok
        ? { title: `${what} saved`, description: "Your changes are live.", variant: "default" }
        : {
            title: `Could not save ${what.toLowerCase()}`,
            description: "Something went wrong. Please try again.",
            variant: "destructive",
          }
    );

  const post = (path: string, body: unknown) =>
    fetch(`${window.wpData.apiUrl}/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // WordPress only honours the login cookie on the REST API when this
        // nonce comes with it. Without the header every save is rejected as
        // rest_forbidden, no matter who is logged in.
        "X-WP-Nonce": window.wpData.nonce,
      },
      credentials: "include",
      body: JSON.stringify(body),
    });

  const onSaveGeneral = async () => {
    // Saving with this field empty used to overwrite a working project ID.
    // Without one the plugin stops sending leads entirely, and nothing the
    // site owner can see changes - the form still submits, the page still
    // says saved. Refuse the save instead of accepting it silently.
    if (!projectId.trim()) {
      toast({
        title: "A project ID is required",
        description: "Leads are only sent once this is filled in, so nothing was saved.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);

    const requests = [
      post("project-id", { project_id: projectId }),
      post("channelflow-settings", { enabled: channelFlowEnabled, utmParams }),
    ];

    // The stored token is never sent to the browser, so the field starts empty
    // even when one is saved. Only post it when something was actually typed,
    // otherwise saving any other setting would wipe the token.
    if (apiToken) {
      requests.push(post("api-token", { api_token: apiToken }));
    }

    const responses = await Promise.all(requests);
    const ok = responses.every((response) => response.ok);
    if (ok) {
      if (apiToken) setApiTokenSet(true);
      setApiToken("");
      setSavedGeneral({ projectId, channelFlowEnabled, utmParams });
    }
    notify(ok, "Settings");
    setLoading(false);
  };

  const onSaveLeadBot = async () => {
    setLoading(true);
    const response = await post("leadbot", { leadbot });
    if (response.ok) setSavedLeadbot(leadbot);
    notify(response.ok, "LeadBot settings");
    setLoading(false);
  };

  const onSaveCustomForms = async () => {
    setLoading(true);
    const response = await post("custom-forms", { enabled: customEnabled });
    if (response.ok) setSavedCustomEnabled(customEnabled);
    notify(response.ok, "Custom forms");
    setLoading(false);
  };

  const onSaveForms = async () => {
    setLoading(true);

    const data =
      activeTab === "divi"
        ? { processContactForm: diviProcessContactForm }
        : {
            forms: structuredClone(forms).map((f) => {
              delete f.title;
              return f;
            }),
          };

    const requests: Promise<Response>[] = [post(activeTab, data)];

    if (activeTab !== "divi") {
      requests.push(post("track-all", { builder: activeTab, enabled: trackAll }));
    }

    const responses = await Promise.all(requests);
    const ok = responses.every((r) => r.ok);
    if (ok) {
      setFormsDirty(false);
      const builder = builderOf(activeTab);
      if (builder) {
        setBuilderData((current) => ({
          ...current,
          [builder.key]: { ...current[builder.key], forms, trackAll },
        }));
      }
    }
    notify(ok, "Forms");
    setLoading(false);
  };

  const setBot = <K extends keyof LeadBotSettings>(key: K, value: LeadBotSettings[K]) =>
    setLeadbot((current) => ({ ...current, [key]: value }));


  const formsContent = (() => {
    // Turning a form on before the connection is complete would send every
    // submission into a rejected request, so the choice is not offered yet.
    if (!connected) {
      return (
        <EmptyState title="Finish the connection first">
          {tokenRequired
            ? "Add your Project ID and API token under Connection before choosing which forms to track. Until both are set, nothing can be sent to LeadTrackr."
            : "Add your Project ID under Connection before choosing which forms to track. Nothing can be sent to LeadTrackr until it is set."}
          <span className="mt-3 block">
            <Button variant="outline" onClick={() => setActiveTab("general")}>
              Go to Connection
            </Button>
          </span>
        </EmptyState>
      );
    }

    if (!isBuilderEnabled(activeTab)) {
      const label = activeTab === "divi" ? "Divi" : builderOf(activeTab)?.label;
      return (
        <EmptyState title={`${label} was not found on this site`}>
          Install and activate {label} and this tab will fill itself with your forms. Nothing
          is broken — there is simply nothing to configure yet.
        </EmptyState>
      );
    }

    if (activeTab === "divi") {
      return (
        <Section
          title="Divi Contact Form"
          description="Divi has no per-form settings, so this is a single switch for every Divi contact form on the site."
        >
          <ToggleField
            id="process-contact-form"
            label="Send Divi Contact Form submissions to LeadTrackr"
            checked={diviProcessContactForm}
            onChange={(checked) => {
              setFormsDirty(true);
              setDiviProcessContactForm(checked);
            }}
          />
        </Section>
      );
    }

    const label = builderOf(activeTab)?.label;

    return (
      <Section
        title={label?.endsWith("Forms") ? label : `${label} forms`}
        description="Pick which forms create a lead in LeadTrackr. A custom name replaces the form title in your reports."
      >
        <ToggleField
          id="track-all-forms"
          label="Track every form automatically"
          hint="Includes forms you add later. Turn this off to choose per form."
          checked={trackAll}
          onChange={(enabled) => {
            setTrackAll(enabled);
            setFormsDirty(true);
          }}
        />

        {(
          <div className="mt-5 overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-2.5 font-medium w-14">ID</th>
                  <th className="px-4 py-2.5 font-medium">Form</th>
                  <th className="px-4 py-2.5 font-medium w-56">Custom name</th>
                  <th className="px-4 py-2.5 font-medium w-20">Send</th>
                </tr>
              </thead>
              <tbody>
                {forms.length > 0 ? (
                  forms.map((form) => (
                    <tr key={`${activeTab}-${form.id}`} className="border-t border-border">
                      <td className="px-4 py-2.5 text-muted-foreground">{form.id}</td>
                      <td className="px-4 py-2.5">{form.title}</td>
                      <td className="px-4 py-2.5">
                        <Input
                          id={`custom-name-${form.id}`}
                          type="text"
                          placeholder={form.title}
                          value={form.customTitle}
                          onChange={(event) => {
                            setFormsDirty(true);
                            setForms(
                              forms.map((f) =>
                                f.id === form.id ? { ...f, customTitle: event.target.value } : f
                              )
                            );
                          }}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Switch
                          id={`send-to-leadtrackr-${form.id}`}
                          aria-label={`Send ${form.title} to LeadTrackr`}
                          checked={trackAll || Boolean(form.sendToLeadTrackr)}
                          disabled={trackAll}
                          onCheckedChange={(checked) => {
                            setFormsDirty(true);
                            setForms(
                              forms.map((f) =>
                                f.id === form.id ? { ...f, sendToLeadTrackr: checked } : f
                              )
                            );
                          }}
                        />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      No forms found in {label} yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    );
  })();

  return (
    <div className="mx-auto max-w-7xl py-8 pr-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img src={logoSvg} className="h-7" alt="LeadTrackr" />
          <span
            className={
              "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm " +
              (connected
                ? "border-primary_branding/30 bg-primary_branding/10 text-primary_branding"
                : "border-border bg-muted text-muted-foreground")
            }
          >
            <span
              className={
                "h-2 w-2 rounded-full " + (connected ? "bg-primary_branding" : "bg-muted-foreground")
              }
              aria-hidden="true"
            />
            {connected
              ? `Connected · project ${projectId}`
              : hasProject
              ? "Incomplete · API token missing"
              : "Not connected"}
          </span>
        </div>
        <div className="flex items-center gap-5 text-sm">
          <ExternalLink href={links.dashboard}>Open dashboard</ExternalLink>
          <ExternalLink href={links.docs.wordpress}>Documentation</ExternalLink>
        </div>
      </header>

      {!connected && (
        <div className="mb-6 rounded-lg border border-border bg-muted/40 p-4 text-sm">
          <p className="font-medium">
            {hasProject
              ? "Add your API token to finish the setup"
              : "Add your Project ID and API token to start collecting leads"}
          </p>
          <p className="text-muted-foreground mt-1">
            {hasProject ? (
              <>
                Your project is set, but leads are still being sent without authentication.{" "}
                <ExternalLink href={links.docs.apiToken}>Where to find your token</ExternalLink>
              </>
            ) : (
              <>
                You will find both under Projects in your LeadTrackr dashboard. No leads are
                sent until the Project ID is filled in.{" "}
                <ExternalLink href={links.docs.createProject}>How to create a project</ExternalLink>
              </>
            )}
          </p>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        orientation="vertical"
        className="grid grid-cols-[13.5rem_minmax(0,1fr)] items-start gap-6"
      >
        <TabsList className="sticky top-10 flex h-auto flex-col items-stretch justify-start bg-transparent p-0">
          <NavGroup>LeadTrackr</NavGroup>
          <TabsTrigger value="overview" className={NAV_ITEM}>
            Overview
          </TabsTrigger>
          <TabsTrigger value="general" className={NAV_ITEM}>
            Connection
          </TabsTrigger>
          <TabsTrigger value="leadbot" className={NAV_ITEM}>
            <span className="flex-1">LeadBot</span>
            <span className="text-xs font-normal text-muted-foreground">
              {savedLeadbot.enabled ? "On" : "Off"}
            </span>
          </TabsTrigger>

          <NavGroup>Forms on this site</NavGroup>
          {activeBuilders.map((builder) => (
            <TabsTrigger key={builder.tab} value={builder.tab} className={NAV_ITEM}>
              <Mark initials={builder.initials} tint={builder.tint} />
              <span className="flex-1">{builder.label}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {builderStatus(builder.key).short}
              </span>
            </TabsTrigger>
          ))}
          {window.wpData.divi.enabled && (
            <TabsTrigger value="divi" className={NAV_ITEM}>
              <Mark initials="Di" tint={DIVI_TINT} />
              <span className="flex-1">Divi</span>
              <span className="text-xs font-normal text-muted-foreground">{diviOn ? "On" : "Off"}</span>
            </TabsTrigger>
          )}
          <TabsTrigger value="custom" className={NAV_ITEM}>
            <Mark initials="</>" tint="bg-muted text-muted-foreground" />
            <span className="flex-1">Custom forms</span>
            <span className="text-xs font-normal text-muted-foreground">
              {savedCustomEnabled ? "On" : "Off"}
            </span>
          </TabsTrigger>
          {inactiveLabels.length > 0 && (
            <p className="mt-3 px-2.5 text-xs leading-relaxed text-muted-foreground">
              Also supported, not active on this site: {inactiveLabels.join(", ")}.
            </p>
          )}
        </TabsList>

        <div>
          <TabsContent value="overview" className="mt-0">
            {connected && window.wpData.status && (
              <StatusCard
                status={window.wpData.status}
                tracksForms={tracksForms}
                leadbotOn={savedLeadbot.enabled}
                hasFormPlugin={activeBuilders.length > 0 || window.wpData.divi.enabled}
                onChooseForms={() =>
                  setActiveTab(activeBuilders[0]?.tab ?? (window.wpData.divi.enabled ? "divi" : "custom"))
                }
              />
            )}
            <Section
              title="Where your leads come from"
              description="Every source on this site that can create a lead in LeadTrackr."
            >
              <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                {activeBuilders.map((builder) => (
                  <li key={builder.tab} className="flex items-center gap-3 px-4 py-3">
                    <Mark initials={builder.initials} tint={builder.tint} size="md" />
                    <span className="flex-1 font-medium">{builder.label}</span>
                    <span className={builderStatus(builder.key).on ? "" : "text-muted-foreground"}>
                      {builderStatus(builder.key).long}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setActiveTab(builder.tab)}>
                      Settings
                    </Button>
                  </li>
                ))}
                {window.wpData.divi.enabled && (
                  <li className="flex items-center gap-3 px-4 py-3">
                    <Mark initials="Di" tint={DIVI_TINT} size="md" />
                    <span className="flex-1 font-medium">Divi</span>
                    <span className={diviOn ? "" : "text-muted-foreground"}>
                      {diviOn ? "Contact forms are tracked" : "Not tracked yet"}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setActiveTab("divi")}>
                      Settings
                    </Button>
                  </li>
                )}
                <li className="flex items-center gap-3 px-4 py-3">
                  <Mark initials="</>" tint="bg-muted text-muted-foreground" size="md" />
                  <span className="flex-1 font-medium">Custom forms</span>
                  <span className={savedCustomEnabled ? "" : "text-muted-foreground"}>
                    {savedCustomEnabled ? "Switched on" : "Switched off"}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setActiveTab("custom")}>
                    Settings
                  </Button>
                </li>
                <li className="flex items-center gap-3 px-4 py-3">
                  <Mark initials="LB" tint="bg-primary_branding/15 text-primary_branding" size="md" />
                  <span className="flex-1 font-medium">LeadBot</span>
                  <span className={savedLeadbot.enabled ? "" : "text-muted-foreground"}>
                    {savedLeadbot.enabled ? "Switched on" : "Switched off"}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setActiveTab("leadbot")}>
                    Settings
                  </Button>
                </li>
              </ul>
              {activeBuilders.length === 0 && !window.wpData.divi.enabled && (
                <p className="mt-3 text-sm text-muted-foreground">
                  No supported form plugin is active on this site.
                </p>
              )}
            </Section>
          </TabsContent>

          <TabsContent value="custom" className="mt-0">
            <Section
              title="Custom forms"
              description="For a form that none of the supported plugins made, such as one built into your theme. Your developer adds one line to the code that handles the form."
            >
              <ToggleField
                id="custom-forms-enabled"
                label="Send custom forms to LeadTrackr"
                hint="Turn this off to keep these forms out of LeadTrackr. The code on your site can stay as it is."
                checked={customEnabled}
                onChange={setCustomEnabled}
              />
              <p className="mb-5 mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
                {(() => {
                  const custom = window.wpData.customForms;
                  if (!custom || !custom.lastAt) {
                    return "Nothing received from your own code yet. Once the line below runs for a submission, it shows here.";
                  }
                  const when = timeAgo(window.wpData.status.now - custom.lastAt);
                  return custom.lastSent
                    ? `Last one received ${when}, from the form "${custom.lastName}".`
                    : `Your code offered a lead ${when}, from the form "${custom.lastName}". It was not sent, because this switch was off.`;
                })()}
              </p>
              <pre className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 text-xs leading-relaxed">
                <code className="bg-transparent p-0">{CUSTOM_FORM_SNIPPET}</code>
              </pre>
              <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                <li>The first value is the name the form gets in LeadTrackr.</li>
                <li>The second is the submitted fields. Name, email, phone and company are recognised by their name.</li>
                <li>Call it once the submission is accepted, in the same request as the visitor's submission.</li>
              </ul>
            </Section>
          </TabsContent>

          <TabsContent value="general" className="mt-0">
            <Section
              title="Connection"
              description="Where this site sends its leads."
            >
              <div className="space-y-5">
                <Field
                  label="Project ID"
                  htmlFor="project-id"
                  hint={
                    <>
                      Find it under Projects in your dashboard.{" "}
                      <ExternalLink href={links.projects}>Open Projects</ExternalLink>
                    </>
                  }
                >
                  <Input
                    id="project-id"
                    name="project-id"
                    type="text"
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                  />
                </Field>

                <Field
                  label="API Token"
                  htmlFor="api-token"
                  badge={apiTokenSet || !tokenRequired ? undefined : "Required"}
                  hint={
                    <>
                      Authenticates this site and sends leads server-side.{" "}
                      <ExternalLink href={links.docs.apiToken}>Where to find your token</ExternalLink>
                    </>
                  }
                >
                  <Input
                    id="api-token"
                    name="api-token"
                    type="password"
                    autoComplete="off"
                    value={apiToken}
                    placeholder={apiTokenSet ? "Saved — type a new token to replace it" : ""}
                    onChange={(event) => setApiToken(event.target.value)}
                  />
                </Field>
              </div>
            </Section>

            <Section
              title="Channel Flow"
              description={
                <>
                  Records the visitor's marketing journey — one entry per session, with the
                  source, campaign and landing page — and attaches it to every lead.{" "}
                  <ExternalLink href={links.docs.channelFlow}>How Channel Flow works</ExternalLink>
                </>
              }
            >
              <div className="space-y-5">
                <ToggleField
                  id="channelflow-enabled"
                  label="Enable Channel Flow tracking"
                  hint="See which channels every lead went through before converting, from the first visit to the form they filled in."
                  checked={channelFlowEnabled}
                  onChange={setChannelFlowEnabled}
                />

                {channelFlowEnabled && (
                  <>
                    <ToggleField
                      id="custom-utm"
                      label="Use custom UTM parameter names"
                      hint="Only needed if your ads use something other than utm_source and friends."
                      checked={showCustomUtm}
                      onChange={(checked) => {
                        setShowCustomUtm(checked);
                        if (!checked) setUtmParams(DEFAULT_UTM);
                      }}
                    />

                    {showCustomUtm && (
                      <div className="ml-7 space-y-4 border-l border-border pl-5">
                        {UTM_FIELDS.map(({ key, label }) => (
                          <Field key={key} label={label} htmlFor={`utm-${key}`}>
                            <Input
                              id={`utm-${key}`}
                              type="text"
                              value={utmParams[key]}
                              placeholder={DEFAULT_UTM[key]}
                              onChange={(event) =>
                                setUtmParams({ ...utmParams, [key]: event.target.value })
                              }
                            />
                          </Field>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </Section>

          </TabsContent>

          <TabsContent value="leadbot" className="mt-0">
            <Section
              title="LeadBot"
              description={
                <>
                  A small contact button in the corner of your site. Visitors can leave a
                  message, call you or start a WhatsApp chat, and every contact becomes a lead
                  in LeadTrackr, with the ad or channel that brought the visitor in.{" "}
                  <ExternalLink href={links.docs.wordpress}>Documentation</ExternalLink>
                </>
              }
            >
              <ToggleField
                id="leadbot-enabled"
                label="Enable the LeadBot on this site"
                hint={
                  hasProject
                    ? "Adds a small script that loads after the page itself, so it does not slow your site down."
                    : "Fill in your Project ID first — the LeadBot needs it to send leads."
                }
                checked={leadbot.enabled}
                onChange={(checked) => setBot("enabled", checked)}
                disabled={!hasProject}
              />
              <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
                Rather have us do it? We can set up the LeadBot for you, or change it later.
                Send a message to{" "}
                <a className="font-medium text-primary_branding hover:underline" href={links.support}>
                  support@leadtrackr.io
                </a>
                .
              </p>
            </Section>

            {!leadbot.enabled && (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                <Section title="How it works" className="self-start">
                  <ol className="space-y-4 text-sm">
                    {[
                      [
                        "A button in the corner of every page",
                        "With a short greeting next to it. You choose the corner, the colour and whose name and photo it shows.",
                      ],
                      [
                        "The visitor picks how to reach you",
                        "A message with their contact details, a phone call, or a WhatsApp chat. A channel only shows when you fill in its number.",
                      ],
                      [
                        "The contact arrives in LeadTrackr as a lead",
                        "With the ad, campaign or channel that brought the visitor to your site, just like a form submission.",
                      ],
                    ].map(([title, text], index) => (
                      <li key={title} className="flex gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary_branding/15 text-xs font-semibold text-primary_branding">
                          {index + 1}
                        </span>
                        <span>
                          <span className="block font-medium">{title}</span>
                          <span className="mt-0.5 block text-muted-foreground">{text}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
                    Useful when visitors would rather call or send a WhatsApp message than fill in
                    a form: those contacts are otherwise not measured. You do not need a form
                    plugin for it.
                  </p>
                  <p className="mt-3 text-sm text-muted-foreground">
                    Nothing is fixed once it is on. The texts, the colours, the corner it sits in
                    and the channels it offers can all be changed on this page at any time, and
                    you see every change in a preview before you save it.
                  </p>
                </Section>

                <aside className="self-start">
                  <Section
                    title="See it first"
                    description="A working example with your current settings. Nothing is added to your site until you switch the LeadBot on."
                  >
                    {showLeadbotExample ? (
                      <iframe
                        title="LeadBot example"
                        srcDoc={previewDoc}
                        sandbox="allow-scripts allow-same-origin allow-popups"
                        className="h-[520px] w-full rounded-md border border-border bg-white"
                      />
                    ) : (
                      <div className="flex h-[220px] flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border bg-muted/40 px-6 text-center">
                        <p className="text-sm text-muted-foreground">
                          Open the example and click the button in its corner to try it.
                        </p>
                        <Button variant="outline" onClick={() => setShowLeadbotExample(true)}>
                          Show a live example
                        </Button>
                      </div>
                    )}
                  </Section>
                </aside>
              </div>
            )}

            {leadbot.enabled && (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div>
                <Section
                  title="Who is talking"
                  description="Shown at the top of the panel. Naming an agent makes the LeadBot speak as “I” instead of “we”."
                >
                  <div className="space-y-5">
                    <Field label="Company name" htmlFor="lb-company">
                      <Input
                        id="lb-company"
                        type="text"
                        value={leadbot.companyName}
                        onChange={(e) => setBot("companyName", e.target.value)}
                      />
                    </Field>
                    <Field label="Agent name" htmlFor="lb-agent" badge="Optional">
                      <Input
                        id="lb-agent"
                        type="text"
                        value={leadbot.agentName}
                        onChange={(e) => setBot("agentName", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="Agent photo"
                      htmlFor="lb-agent-photo"
                      badge="Optional"
                      hint="Full URL to a square image."
                    >
                      <Input
                        id="lb-agent-photo"
                        type="url"
                        value={leadbot.agentPhoto}
                        onChange={(e) => setBot("agentPhoto", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="Greeting"
                      htmlFor="lb-greeting"
                      badge="Optional"
                      hint="Leave empty to use the built-in greeting for the visitor's language."
                    >
                      <Input
                        id="lb-greeting"
                        type="text"
                        value={leadbot.greeting}
                        onChange={(e) => setBot("greeting", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="Response time"
                      htmlFor="lb-response-time"
                      badge="Optional"
                      hint="For example: Average response time: within 15 minutes."
                    >
                      <Input
                        id="lb-response-time"
                        type="text"
                        value={leadbot.responseTimeText}
                        onChange={(e) => setBot("responseTimeText", e.target.value)}
                      />
                    </Field>
                  </div>
                </Section>

                <Section
                  title="Channels"
                  description="A channel only appears when you fill in its details. Leave both empty for a message-only LeadBot."
                >
                  <div className="space-y-5">
                    <Field
                      label="Phone number"
                      htmlFor="lb-phone"
                      badge="Optional"
                      hint="Shown as a call button."
                    >
                      <Input
                        id="lb-phone"
                        type="tel"
                        value={leadbot.phone}
                        onChange={(e) => setBot("phone", e.target.value)}
                      />
                    </Field>
                    <Field
                      label="WhatsApp number"
                      htmlFor="lb-whatsapp"
                      badge="Optional"
                      hint="International format, for example +31612345678."
                    >
                      <Input
                        id="lb-whatsapp"
                        type="tel"
                        value={leadbot.whatsapp}
                        onChange={(e) => setBot("whatsapp", e.target.value)}
                      />
                    </Field>

                    <ToggleField
                      id="lb-call-tracking"
                      label="Activate YesWeTrack call tracking in the LeadBot"
                      hint="Shows the dynamically inserted YesWeTrack number instead of the one above, for both the displayed number and the call link. Only useful on sites that already run YesWeTrack call tracking."
                      checked={leadbot.callTracking}
                      onChange={(checked) => setBot("callTracking", checked)}
                    />
                    <ToggleField
                      id="lb-wa-interceptor"
                      label="Intercept existing WhatsApp links"
                      hint="Clicks on wa.me links already on your pages open the LeadBot first, so the conversation is captured as a lead."
                      checked={leadbot.whatsappInterceptor}
                      onChange={(checked) => setBot("whatsappInterceptor", checked)}
                    />
                    <ToggleField
                      id="lb-wa-phone-question"
                      label="Ask for a phone number in the WhatsApp flow"
                      hint="Turn off to send visitors straight through to WhatsApp. The lead still arrives, without a phone number."
                      checked={leadbot.whatsappPhoneQuestion}
                      onChange={(checked) => setBot("whatsappPhoneQuestion", checked)}
                    />
                  </div>
                </Section>

                <Section title="Appearance">
                  <div className="space-y-5">
                    <Field label="Corner" htmlFor="lb-position">
                      <select
                        id="lb-position"
                        className="w-full"
                        value={leadbot.position}
                        onChange={(e) => setBot("position", e.target.value as "right" | "left")}
                      >
                        <option value="right">Bottom right</option>
                        <option value="left">Bottom left</option>
                      </select>
                    </Field>

                    <div className="flex gap-4">
                      <Field label="Distance from bottom" htmlFor="lb-offset-bottom">
                        <Input
                          id="lb-offset-bottom"
                          type="number"
                          value={leadbot.offsetBottom}
                          onChange={(e) => setBot("offsetBottom", Number(e.target.value))}
                        />
                      </Field>
                      <Field label="Distance from the side" htmlFor="lb-offset-side">
                        <Input
                          id="lb-offset-side"
                          type="number"
                          value={leadbot.offsetSide}
                          onChange={(e) => setBot("offsetSide", Number(e.target.value))}
                        />
                      </Field>
                    </div>

                    <Field label="Language" htmlFor="lb-language">
                      <select
                        id="lb-language"
                        className="w-full"
                        value={leadbot.language}
                        onChange={(e) =>
                          setBot("language", e.target.value as "auto" | "nl" | "en")
                        }
                      >
                        <option value="auto">Follow the page language</option>
                        <option value="nl">Nederlands</option>
                        <option value="en">English</option>
                      </select>
                    </Field>

                    <Field
                      label="Brand colour"
                      htmlFor="lb-primary"
                      badge="Optional"
                      hint="Leave empty to keep the LeadTrackr green."
                    >
                      <div className="flex items-center gap-3">
                        <input
                          id="lb-primary"
                          type="color"
                          value={leadbot.themePrimary || "#52b483"}
                          onChange={(e) => setBot("themePrimary", e.target.value)}
                        />
                        <Input
                          type="text"
                          aria-label="Brand colour hex"
                          placeholder="#52b483"
                          value={leadbot.themePrimary}
                          onChange={(e) => setBot("themePrimary", e.target.value)}
                        />
                      </div>
                    </Field>

                    <Field
                      label="Hover colour"
                      htmlFor="lb-primary-hover"
                      badge="Optional"
                      hint="A slightly darker shade of your brand colour."
                    >
                      <div className="flex items-center gap-3">
                        <input
                          id="lb-primary-hover"
                          type="color"
                          value={leadbot.themePrimaryHover || "#3e8762"}
                          onChange={(e) => setBot("themePrimaryHover", e.target.value)}
                        />
                        <Input
                          type="text"
                          aria-label="Hover colour hex"
                          placeholder="#3e8762"
                          value={leadbot.themePrimaryHover}
                          onChange={(e) => setBot("themePrimaryHover", e.target.value)}
                        />
                      </div>
                    </Field>

                    <Field label="Corner rounding" htmlFor="lb-radius">
                      <Input
                        id="lb-radius"
                        type="number"
                        value={leadbot.themeRadius}
                        onChange={(e) => setBot("themeRadius", Number(e.target.value))}
                      />
                    </Field>

                    <ToggleField
                      id="lb-teaser"
                      label="Show the teaser bubble"
                      hint="The short message that appears next to the launcher."
                      checked={leadbot.teaser}
                      onChange={(checked) => setBot("teaser", checked)}
                    />
                    <ToggleField
                      id="lb-launcher"
                      label="Show the launcher button"
                      hint="Turn off to hide the button entirely and only use the WhatsApp interception above."
                      checked={leadbot.launcher}
                      onChange={(checked) => setBot("launcher", checked)}
                    />
                  </div>
                </Section>
                </div>

                <aside className="lg:sticky lg:top-8 self-start">
                  <Section
                    title="Live preview"
                    description="Your changes appear here a moment after you make them. Submissions in this preview are discarded — no lead is created."
                  >
                    <iframe
                      title="LeadBot preview"
                      srcDoc={previewDoc}
                      sandbox="allow-scripts allow-same-origin allow-popups"
                      className="h-[520px] w-full rounded-md border border-border bg-white"
                    />
                  </Section>
                </aside>
              </div>
            )}

          </TabsContent>

          {[...BUILDERS.map((b) => b.tab), "divi"].map((tab) => (
            <TabsContent key={tab} value={tab} className="mt-0">
              {formsContent}
            </TabsContent>
          ))}
        </div>
      </Tabs>

      {/* Sits above everything and only appears once something changed, so the
          page can never look finished while an edit is still unsaved. */}
      {dirty && (
        <div className="sticky bottom-4 z-20 mt-3 flex items-center justify-between gap-4 rounded-xl border bg-card px-5 py-3 shadow-lg">
          <p className="text-sm font-medium">You have unsaved changes</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" disabled={loading} onClick={discardChanges}>
              Discard
            </Button>
            <Button
              disabled={loading}
              onClick={
                activeTab === "general"
                  ? onSaveGeneral
                  : activeTab === "leadbot"
                  ? onSaveLeadBot
                  : activeTab === "custom"
                  ? onSaveCustomForms
                  : onSaveForms
              }
            >
              {loading ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
