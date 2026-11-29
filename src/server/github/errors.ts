/** Why a GitHub poll did not work, each with a plain fix for the card. */

/** gh is missing or not logged in: nothing to retry until the user fixes it. */
export class GithubUnavailable extends Error {}

/** GitHub said slow down: wait until `resetAt` (ms since epoch). */
export class GithubRateLimited extends Error {
  constructor(readonly resetAt: number) {
    super('GitHub asked us to slow down');
  }
}

/** The token was refused (logged out, expired): fetch a new one next time. */
export class GithubAuthFailed extends Error {}

/** Any other answer we cannot use (network down, 5xx, a malformed body). */
export class GithubFailed extends Error {}

export const NO_GH =
  'The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, then run: gh auth login';
export const NOT_LOGGED_IN = 'The GitHub CLI is not logged in. Run: gh auth login';
