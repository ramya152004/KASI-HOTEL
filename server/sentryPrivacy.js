const sensitiveField = /authorization|cookie|password|passwd|token|jwt|secret|api[_-]?key/i;
const sensitiveHeader = /^(authorization|cookie|set-cookie|proxy-authorization|x-auth-token|x-access-token)$/i;

function scrubString(value) {
  return value
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [Filtered]")
    .replace(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[Filtered JWT]")
    .replace(
      /\b(password|passwd|access_token|refresh_token|token|jwt|authorization)\b["']?\s*[:=]\s*["']?[^&\s,;}"']+/gi,
      "$1=[Filtered]",
    )
    .replace(/\b(cookie|set-cookie)\s*[:=]\s*[^;\r\n]+/gi, "$1=[Filtered]");
}

function scrubValue(value) {
  if (typeof value === "string") {
    return scrubString(value);
  }
  if (Array.isArray(value)) {
    return value.map(scrubValue);
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (sensitiveField.test(key)) {
        delete value[key];
      } else {
        value[key] = scrubValue(value[key]);
      }
    }
  }
  return value;
}

function scrubRequest(request) {
  if (!request) return;
  delete request.data;
  delete request.cookies;
  delete request.query_string;
  if (request.headers) {
    for (const name of Object.keys(request.headers)) {
      if (sensitiveHeader.test(name)) {
        delete request.headers[name];
      }
    }
  }
  if (typeof request.url === "string") {
    request.url = scrubString(request.url.split(/[?#]/, 1)[0]);
  }
}

export function scrubSentryEvent(event) {
  scrubRequest(event.request);
  return scrubValue(event);
}

export function scrubSentryBreadcrumb(breadcrumb) {
  if (breadcrumb?.data) {
    for (const key of Object.keys(breadcrumb.data)) {
      if (key === "url" && typeof breadcrumb.data[key] === "string") {
        breadcrumb.data[key] = scrubString(breadcrumb.data[key].split(/[?#]/, 1)[0]);
      }
    }
  }
  return scrubValue(breadcrumb);
}
