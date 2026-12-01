import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import {
  deleteSmtpSettings,
  getSmtpSettings,
  saveSmtpSettings,
  testSmtpSettings,
} from "../../../services/smtpService";
import { confirmAction } from "../../../utils/confirmAction";
import { showToast } from "../../../utils/showToast";

// Settings -> Email (company admins). Each company enters its own outgoing
// mail server; PeopleDesk sends that company's welcome, leave and password
// emails through it. Without settings, the company simply gets no emails.

const ENCRYPTIONS = [
  { value: "ssl", label: "SSL/TLS", port: 465, hint: "Encrypted from the start. Usually port 465." },
  { value: "starttls", label: "STARTTLS", port: 587, hint: "Starts plain, then switches to encryption. Usually port 587." },
  { value: "none", label: "None", port: 25, hint: "Not encrypted: passwords and emails travel in plain text. Avoid unless your provider requires it." },
];

// Common providers, so admins don't have to look these up.
const PRESETS = [
  { key: "custom", label: "Other / custom" },
  { key: "zoho", label: "Zoho Mail (India)", host: "smtp.zoho.in", encryption: "ssl", port: 465 },
  { key: "google", label: "Google Workspace / Gmail", host: "smtp.gmail.com", encryption: "ssl", port: 465, note: "Use an App Password, not the normal account password." },
  { key: "microsoft", label: "Microsoft 365 / Outlook", host: "smtp.office365.com", encryption: "starttls", port: 587 },
  { key: "brevo", label: "Brevo", host: "smtp-relay.brevo.com", encryption: "starttls", port: 587, note: "The password is a Brevo SMTP key." },
  { key: "ses", label: "Amazon SES (Mumbai)", host: "email-smtp.ap-south-1.amazonaws.com", encryption: "starttls", port: 587, note: "Use SES SMTP credentials, not your AWS login." },
  { key: "ethereal", label: "Ethereal (testing only)", host: "smtp.ethereal.email", encryption: "starttls", port: 587, note: "Fake inbox for testing: nothing is delivered to real people." },
];

const EMPTY = {
  host: "",
  port: 587,
  encryption: "starttls",
  username: "",
  password: "",
  from_name: "",
  from_email: "",
  reply_to: "",
  is_active: true,
};

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";
const hintClass = "mt-1 text-xs text-slate-500";
const primaryButton =
  "rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";

const toForm = (settings) =>
  settings
    ? {
        host: settings.host,
        port: settings.port,
        encryption: settings.encryption,
        username: settings.username,
        password: "",
        from_name: settings.from_name,
        from_email: settings.from_email,
        reply_to: settings.reply_to ?? "",
        is_active: settings.is_active,
      }
    : EMPTY;

const formatTime = (value) =>
  value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";

function StatusCard({ settings }) {
  let tone = "border-slate-200 bg-slate-50 text-slate-700";
  let title = "Email isn't set up";
  let detail =
    "Your company won't send welcome, leave or password-reset emails until you add your mail server below.";

  if (settings && !settings.is_active) {
    tone = "border-amber-200 bg-amber-50 text-amber-700";
    title = "Email is switched off";
    detail = "Your settings are saved, but PeopleDesk won't send emails until you switch them back on.";
  } else if (settings?.last_test_ok === true) {
    tone = "border-green-200 bg-green-50 text-green-700";
    title = "Email is working";
    detail = `Last test passed on ${formatTime(settings.last_tested_at)}.`;
  } else if (settings?.last_test_ok === false) {
    tone = "border-red-200 bg-red-50 text-red-700";
    title = "The last test failed";
    detail = settings.last_test_error;
  } else if (settings) {
    tone = "border-blue-200 bg-blue-50 text-blue-800";
    title = "Saved, not tested yet";
    detail = "Send a test email to check that the settings work.";
  }

  return (
    <div className={`rounded-xl border p-4 ${tone}`} role="status">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm">{detail}</p>
      {settings?.updated_at && (
        <p className="mt-2 text-xs opacity-80">
          Last changed {formatTime(settings.updated_at)}
          {settings.updated_by ? ` by ${settings.updated_by}` : ""}
        </p>
      )}
    </div>
  );
}

export default function EmailSettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState(null); // what's saved on the server
  const [allowedPorts, setAllowedPorts] = useState([25, 465, 587, 2525]);
  const [form, setForm] = useState(EMPTY);
  const [preset, setPreset] = useState("custom");
  const [testTo, setTestTo] = useState(user?.email ?? "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState(null); // { tone: "success" | "error", text }

  useEffect(() => {
    let cancelled = false;
    getSmtpSettings()
      .then((data) => {
        if (cancelled) return;
        setSettings(data.settings);
        setForm(toForm(data.settings));
        if (data.allowed_ports) setAllowedPorts(data.allowed_ports);
      })
      .catch((err) => !cancelled && setMessage({ tone: "error", text: err.message }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  // Picking an encryption also picks its usual port, unless the admin had
  // already chosen a non-standard one.
  const changeEncryption = (value) => {
    const next = ENCRYPTIONS.find((option) => option.value === value);
    const standardPorts = ENCRYPTIONS.map((option) => option.port);
    setForm((current) => ({
      ...current,
      encryption: value,
      port: standardPorts.includes(Number(current.port)) ? next.port : current.port,
    }));
  };

  const applyPreset = (key) => {
    setPreset(key);
    const chosen = PRESETS.find((option) => option.key === key);
    if (chosen?.host) {
      setForm((current) => ({ ...current, host: chosen.host, encryption: chosen.encryption, port: chosen.port }));
    }
  };

  // Unsaved edits? (Testing always uses what's saved on the server.)
  const saved = toForm(settings);
  const dirty =
    Boolean(form.password) ||
    Object.keys(EMPTY).some((key) => key !== "password" && String(form[key]) !== String(saved[key]));

  const handleSave = async (event) => {
    event.preventDefault();
    setMessage(null);
    setSaving(true);
    try {
      const payload = { ...form, port: Number(form.port) };
      if (!payload.password) delete payload.password; // keep the saved one
      const data = await saveSmtpSettings(payload);
      setSettings(data.settings);
      setForm(toForm(data.settings));
      setMessage({ tone: "success", text: data.message });
    } catch (err) {
      setMessage({ tone: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setMessage(null);
    setTesting(true);
    // The result shows as a toast: the message area is at the top of the
    // page, far from this button.
    showToast({ tone: "loading", title: "Sending test email...", text: `To ${testTo.trim()}` });
    try {
      const data = await testSmtpSettings(testTo.trim());
      showToast({ tone: "success", title: "Test email sent", text: data.message });
    } catch (err) {
      showToast({ tone: "error", title: "Test email failed", text: err.message });
    } finally {
      // The result (pass or fail) is saved on the server: reload the status.
      getSmtpSettings()
        .then((data) => setSettings(data.settings))
        .catch(() => {});
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirmAction({
      title: "Remove email settings?",
      text: "Your company will stop sending emails (welcome, leave, password reset) until they're set up again.",
      confirmText: "Remove",
      tone: "danger",
    });
    if (!confirmed) return;

    setMessage(null);
    try {
      const data = await deleteSmtpSettings();
      setSettings(null);
      setForm(EMPTY);
      setPreset("custom");
      setMessage({ tone: "success", text: data.message });
    } catch (err) {
      setMessage({ tone: "error", text: err.message });
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-500 shadow-sm">
        Loading email settings...
      </div>
    );
  }

  const encryption = ENCRYPTIONS.find((option) => option.value === form.encryption);
  const presetNote = PRESETS.find((option) => option.key === preset)?.note;
  const busy = saving || testing;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <StatusCard settings={settings} />

      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={`rounded-lg p-3 text-sm ${message.tone === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}
        >
          {message.text}
        </p>
      )}

      <form onSubmit={handleSave} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Mail server (SMTP)</h2>
          <p className="mt-1 text-sm text-slate-500">
            The outgoing mail server your company already uses. Your email provider or IT team can give you these details.
          </p>
        </div>

        <div>
          <label htmlFor="smtp-preset" className={labelClass}>Provider</label>
          <select id="smtp-preset" value={preset} onChange={(e) => applyPreset(e.target.value)} className={inputClass} disabled={busy}>
            {PRESETS.map((option) => (
              <option key={option.key} value={option.key}>{option.label}</option>
            ))}
          </select>
          <p className={hintClass}>{presetNote ?? "Fills in the host, port and encryption for common providers."}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
          <div>
            <label htmlFor="smtp-host" className={labelClass}>SMTP host</label>
            <input id="smtp-host" value={form.host} onChange={(e) => set("host", e.target.value)} placeholder="smtp.yourprovider.com" required autoComplete="off" spellCheck={false} className={inputClass} disabled={busy} />
          </div>
          <div>
            <label htmlFor="smtp-encryption" className={labelClass}>Encryption</label>
            <select id="smtp-encryption" value={form.encryption} onChange={(e) => changeEncryption(e.target.value)} className={inputClass} disabled={busy}>
              {ENCRYPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="smtp-port" className={labelClass}>Port</label>
            <select id="smtp-port" value={form.port} onChange={(e) => set("port", Number(e.target.value))} className={inputClass} disabled={busy}>
              {allowedPorts.map((port) => (
                <option key={port} value={port}>{port}</option>
              ))}
            </select>
          </div>
        </div>
        <p className={`-mt-3 text-xs ${form.encryption === "none" ? "text-amber-700" : "text-slate-500"}`}>{encryption?.hint}</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="smtp-username" className={labelClass}>Username</label>
            <input id="smtp-username" value={form.username} onChange={(e) => set("username", e.target.value)} placeholder="noreply@yourcompany.com" required autoComplete="off" spellCheck={false} className={inputClass} disabled={busy} />
          </div>
          <div>
            <label htmlFor="smtp-password" className={labelClass}>Password</label>
            <input
              id="smtp-password"
              type="password"
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              placeholder={settings?.has_password ? "Saved: leave blank to keep it (re-enter if you change the server or username)" : ""}
              required={!settings?.has_password}
              autoComplete="new-password"
              className={inputClass}
              disabled={busy}
            />
            <p className={hintClass}>Stored encrypted. It's never shown again after saving.</p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-6">
          <h2 className="text-lg font-semibold text-slate-900">Sender</h2>
          <p className="mt-1 text-sm text-slate-500">What employees see in their inbox.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="smtp-from-name" className={labelClass}>From name</label>
            <input id="smtp-from-name" value={form.from_name} onChange={(e) => set("from_name", e.target.value)} placeholder={`${user?.organization?.name ?? "Your company"} HR`} required maxLength={150} className={inputClass} disabled={busy} />
          </div>
          <div>
            <label htmlFor="smtp-from-email" className={labelClass}>From email</label>
            <input id="smtp-from-email" type="email" value={form.from_email} onChange={(e) => set("from_email", e.target.value)} placeholder="noreply@yourcompany.com" required className={inputClass} disabled={busy} />
            <p className={hintClass}>Usually the same address as the username.</p>
          </div>
          <div>
            <label htmlFor="smtp-reply-to" className={labelClass}>Reply-to email (optional)</label>
            <input id="smtp-reply-to" type="email" value={form.reply_to} onChange={(e) => set("reply_to", e.target.value)} placeholder="hr@yourcompany.com" className={inputClass} disabled={busy} />
            <p className={hintClass}>Where replies go, e.g. your HR inbox.</p>
          </div>
          <label className="flex items-start gap-3 self-center rounded-lg border border-slate-200 p-3">
            <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} className="mt-1" disabled={busy} />
            <span>
              <span className="block text-sm font-medium text-slate-800">Send emails</span>
              <span className="block text-xs text-slate-500">Untick to pause all emails without deleting the settings.</span>
            </span>
          </label>
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-6">
          {settings && (
            <button type="button" onClick={handleDelete} className="mr-auto rounded-lg px-4 py-2 font-semibold text-red-600 hover:bg-red-50" disabled={busy}>
              Remove settings
            </button>
          )}
          <button type="submit" className={primaryButton} disabled={busy || (settings && !dirty)}>
            {saving ? "Saving..." : settings ? "Save changes" : "Save settings"}
          </button>
        </div>
      </form>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Send a test email</h2>
          <p className="mt-1 text-sm text-slate-500">Checks the saved settings by sending one email.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem] flex-1">
            <label htmlFor="smtp-test-to" className={labelClass}>Send to</label>
            <input id="smtp-test-to" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} className={inputClass} disabled={busy} />
          </div>
          <button type="button" onClick={handleTest} className={secondaryButton} disabled={busy || !settings || dirty}>
            {testing ? "Sending..." : "Send test email"}
          </button>
        </div>
        {!settings && <p className={hintClass}>Save the settings first.</p>}
        {settings && dirty && <p className="text-xs text-amber-700">Save your changes first: the test uses the saved settings.</p>}
      </section>
    </div>
  );
}