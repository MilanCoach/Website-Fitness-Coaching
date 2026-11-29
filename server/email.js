import { EMAIL_TEMPLATES } from "./email-templates.js";

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "{": "&#123;", "}": "&#125;" };
const escapeText = value => value.replace(/[&<>"'{}]/g, character => entities[character]).replace(/\r?\n/g, "<br>");

// Prepare a template request without replacing the existing retry transport.
// Values apply only to this send; Plunk must not persist operational details as
// contact fields. Booleans and numbers retain their types for template logic.
export function templateMessage(templateKey, { to, reply, data = {} }) {
  const template = EMAIL_TEMPLATES[templateKey];
  if (!template) throw new TypeError("Unknown email template");
  return {
    template,
    to,
    ...(reply ? { reply } : {}),
    data: Object.fromEntries(Object.entries(data).map(([key, value]) => [
      key, { value: typeof value === "string" ? escapeText(value) : value, persistent: false }
    ]))
  };
}
