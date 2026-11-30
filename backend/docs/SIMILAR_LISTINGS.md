# Similar listings

A signed-in member can request `GET /api/v1/home/{listingId}/similar` for a visible listing. The response is an array of up to three cards with `id`, `title`, `category`, `price`, `listingType`, and `imageUrl` (null if no photo is stored).

The service matches the source category case insensitively, excludes the source, and applies the shared marketplace visibility rules before ranking by listing date and ID, newest first. Sold, donated, reserved, moderation restricted, and seller hidden listings are excluded. Legacy listings without a status are treated as available, consistent with marketplace lifecycle behavior.

An uncategorized source or no eligible matches returns `[]`. A malformed ID returns `400`. A missing or hidden source returns `404`.
