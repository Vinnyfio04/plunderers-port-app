# Prompt 77 — diagnose and repair real-model authentication

Student request: “Help me fix the HTTP 401 error so we can verify the Decision API with the real AI model.”

Inspect the provider URL, private key loading and safe credential metadata without printing, storing or committing secrets. Diagnose authentication with bounded read-only requests and fixed/allowlisted error output. Once the user privately replaces any expired credential, restart only the verified backend and run one bounded real-provider browser demonstration on isolated synthetic data. Preserve the Feature-1 work and all production IDs; no trades, Feature-2/3 implementation, dependency installation, commit or push.

Initial diagnosis: the ignored local key has no whitespace, mismatched quotes or placeholder formatting, and the configured host is official. Both the existing private loader and Node's built-in --env-file loader read the assignment. A read-only provider request returned HTTP 401 with machine code expired_secret_key. Ask the student to replace OPENAI_API_KEY privately in the ignored root .env and confirm readiness; never ask them to paste the key into chat. Improve safe app guidance using fixed messages for recognized codes and test that raw provider messages cannot reflect a credential.

Follow-up: student replied Ready after privately replacing the key. A read-only authentication/model check returned HTTP 200. Restarted the verified backend with the new key privately loaded, then the bounded real-model browser command passed with actual analyst wait/downward/sufficient and reviewer accept; responses matched SQLite and PNG hashes. No order/fill, commit or push. See the prompt-77 verification resolution and safe evidence JSON.
