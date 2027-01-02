# GitHub App for Daily updates

The dashboard fills in people's own commits in Daily updates ([how it works](../features/github.md)). GitHub sends the commits to a GitHub App that is registered once. Until its four values are set in Vercel, nothing about GitHub is shown in the dashboard.

## Register the app (once)

An owner of the organisation does this in GitHub: **organisation → Settings → Developer settings → GitHub Apps → New GitHub App**. Replace `https://your-app.example.com` with the address of the dashboard.

| Field                                                  | Value                                                                                         |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| GitHub App name                                        | Any free name, for example `Academy daily updates`. People see it when they connect.          |
| Homepage URL                                           | `https://your-app.example.com`                                                                |
| Callback URL                                           | `https://your-app.example.com/api/github/callback`                                            |
| Expire user authorization tokens                       | On                                                                                            |
| Request user authorization (OAuth) during installation | Off: connecting starts in the dashboard, and an answer that did not start there is refused    |
| Setup URL                                              | `https://your-app.example.com/settings/user?github=connected`, with **Redirect on update** on |
| Webhook                                                | Active, `https://your-app.example.com/api/github/webhook`, SSL verification on                |
| Webhook secret                                         | A long random value, for example from `openssl rand -hex 32`                                  |
| Repository permissions                                 | **Contents: Read-only**. GitHub adds Metadata: Read-only by itself. Nothing else.             |
| Subscribe to events                                    | **Push**                                                                                      |
| Where can this GitHub App be installed?                | **Any account**, so people can also choose repositories in their own accounts                 |

Then choose **Generate a new client secret** on the app's page.

## Set the values

In Vercel, add these for Production and redeploy. It stays off until all four are set.

| Variable                | Where it comes from                                                      |
| ----------------------- | ------------------------------------------------------------------------ |
| `GH_APP_SLUG`           | The last part of the app's public link, `https://github.com/apps/<slug>` |
| `GH_APP_CLIENT_ID`      | **Client ID** on the app's page (not the App ID)                         |
| `GH_APP_CLIENT_SECRET`  | The client secret. Secret.                                               |
| `GH_APP_WEBHOOK_SECRET` | The webhook secret. Secret.                                              |

## Allow the organisations' repositories (once for each organisation)

An owner opens `https://github.com/apps/<slug>/installations/new`, picks the organisation and chooses all or some repositories. Members who try it themselves send the owner a request instead.

## Check that it works

1. Connect in **User settings → GitHub**.
2. Push a commit to a chosen repository and open Daily updates.
3. If the line is missing, open the app's **Advanced → Recent Deliveries** in GitHub.

| What the delivery shows  | Meaning                                                                                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No delivery              | The repository is not chosen, or the app is not subscribed to Push                                                                                                                           |
| `401`                    | The webhook secret in GitHub and in Vercel differ                                                                                                                                            |
| `404`                    | The four values are not set in that deployment                                                                                                                                               |
| `200` and `"recorded":0` | The person who pushed has not connected, the commit is someone else's, its email names nobody and it was pushed before, it is a merge, it was recorded before, or it is more than 7 days old |

### "Could not connect GitHub"

The production log line `Connecting GitHub failed` holds GitHub's own reason.

| `reason` ends with             | What to do                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `incorrect_client_credentials` | Generate a new client secret, save it as `GH_APP_CLIENT_SECRET` and redeploy                           |
| `redirect_uri_mismatch`        | Add `<NEXT_PUBLIC_APP_URL>/api/github/callback` to the app's callback URLs                             |
| `unverified_user_email`        | The person verifies their main email address on GitHub                                                 |
| `bad_verification_code`        | The answer was used already or is too old: connect again                                               |
| No `reason`                    | GitHub said yes or was not reached: look at `errorType` and the database log for `link_github_account` |

If it connects but says some of today's commits could not be loaded, the line is `Loading today’s commits failed`. Its `reason` says what was asked and GitHub's answer, without naming the repository.

## Summaries

Summaries need no key. The app uses the token Vercel puts on each request, so **Project → Settings → Security → Secure Backend Access with OIDC Federation** must be on. It is on unless someone turned it off.

The model is set in `modules/github/summary.ts`. It is one that Vercel's free AI Gateway credit covers. As long as nobody buys credits, a used-up credit means no summaries, not a bill. Check a new model against Vercel's list of free models before changing it.

When no summary appears, the line with the commit messages stays and the production log says `Summarising commits failed`.

| `reason`                                        | What to do                                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `403 customer_verification_required`            | The Vercel team has no payment method. Add one. The free credit still applies as long as nobody buys credits      |
| `no Vercel OIDC token`                          | Turn on the setting above and redeploy. On a developer's computer this is normal.                                 |
| Starts with a number, such as `402` or `429`    | The gateway refused; the words after it are its own short code. Look at the credit under **AI Gateway** in Vercel |
| `an answer without text` or `in another format` | The model's answer could not be used. If it keeps happening, choose another model                                 |
| No `reason`                                     | The service did not answer in time, or the database refused: look at `errorType`                                  |

## Turn it off

Remove the four values in Vercel and redeploy: the settings section and the lines disappear, and deliveries are answered `404`. To take away access completely, delete the app in GitHub.
