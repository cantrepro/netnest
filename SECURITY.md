# Security and privacy

Please report a suspected security or privacy problem privately. On the GitHub repository, open **Security → Advisories → Report a vulnerability**. If private reporting is unavailable, open a general issue asking for a private contact method. Leave the details out of the public issue.

Include the NetNest version, platform, expected behavior, actual behavior, and steps using a fictional portfolio. Remove identifying details from logs. Never attach real financial data, backups, signing files, or credentials.

## Protecting your portfolio

- Use a trusted device and browser profile. NetNest stores data locally without application-level encryption. Privacy mode only changes what the interface displays.
- Keep JSON backups and CSV exports private. Check the destination before sharing a file. There is no server-side recovery.
- Use an origin dedicated to NetNest when hosting the web app. Scripts on the same origin can read browser storage.
- Automatic price lookups are optional. Review [which providers receive symbols and currency codes](docs/guide.md#prices-and-network-requests) before using them.
- Download builds from a trusted release and check the published SHA-256 hashes. For Android updates, keep using the same signing certificate.
