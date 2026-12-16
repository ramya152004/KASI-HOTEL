export function createCorsOptions(allowedOrigins) {
  return {
    origin(origin, callback) {
      callback(null, Boolean(origin && allowedOrigins.includes(origin)));
    },
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    optionsSuccessStatus: 204,
  };
}

export function rejectDisallowedPreflight(req, res, next) {
  if (req.method === "OPTIONS" && req.get("origin")) {
    return res.status(403).json({ message: "Origin is not allowed." });
  }
  return next();
}
