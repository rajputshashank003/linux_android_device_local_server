# Public hosted application origin

Published applications contain executable web content and must not share the MyFile admin origin. Admin API authentication and Dev terminal authorization are origin-sensitive; serving an application at `/hosted/<id>/` on the admin hostname would let application JavaScript share the admin browser origin.

## Safe default

Publication is disabled unless both environment variables are configured to distinct HTTPS hostnames:

- `MYFOREVER_ADMIN_ORIGIN=https://admin.example.invalid`
- `MYFOREVER_HOSTED_APPS_ORIGIN=https://apps.example.invalid`

Use real hostnames that you control. Route the hosted-app hostname through the existing HTTPS ingress to the same MyForever server. The application does not change DNS or tunnel configuration. If the separate hostname is not routed, published application URLs will not be reachable.

The server redirects legacy `/hosted/<id>/` requests on the configured admin hostname to the separate app origin. Requests on that app origin are proxied only for applications marked public. Private applications continue to require MyForever authentication.

If either origin is unset, malformed, non-HTTPS, or uses the same hostname, public publication fails closed. Existing deployment records and application files remain intact; their public URLs are not advertised until a valid separate origin is configured. Unpublishing remains available.

## State-changing request checks

Authenticated POST, PUT, and DELETE requests to MyForever routes reject cross-origin `Origin` values and cross-site Fetch Metadata. This prevents cross-origin forms or credentialed requests from mutating admin state. Requests to registered hosted-app routes are handled by the app proxy and retain that application's own CORS behavior.

## Limitations

A distinct hostname is a distinct browser origin, but a subdomain can still be same-site for cookie policy. MyForever admin APIs do not use application cookies for authentication; they retain server-side Basic authentication. Do not add wildcard credentialed CORS to admin routes. For stronger site isolation, use a separately registrable domain and keep its browser credentials separate.

This change does not configure Cloudflare, DNS, or the Termux supervisor. Operators must configure the two origin values and route the app hostname before enabling publication.
