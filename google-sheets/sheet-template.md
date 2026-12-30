# Google Sheet Database Layout

Running `setupSheet()` in `Code.gs` creates these 5 tabs automatically:

## 1. `Users` (Allow-list for Google Sign-In)
| Column | Example | Notes |
| :--- | :--- | :--- |
| `id` | `u-admin` | Unique short ID (e.g. `u-alex`, `u-sam`) |
| `email` | `you@gmail.com` | **Exact Google account email** allowed to sign in |
| `displayName` | `Alex` | Name shown in the app |
| `role` | `admin` or `member` | Only `admin` can create/edit/delete tasks, pay out, or lock themes site-wide |
| `activeTheme` | `minimal-slate` | Matches a theme `id` from `Themes` |
| `active` | `TRUE` | Set `FALSE` to revoke access instantly |

## 2. `Tasks`
`id` | `title` | `description` | `bounty` | `status` (`open`, `claimed`, `assigned`, `pending_payout`, `paid`) | `assignedTo` | `deadline` (`YYYY-MM-DD`) | `category` | `createdBy` | `createdAt` | `updatedAt`

## 3. `Themes`
`id` | `name` | `description` | `isBuiltIn` | `tokensJson` | `createdBy` | `updatedAt`

> Tip: You can introduce a new theme either from the in-app **Theme Studio** or by pasting a new row into `Themes`.

## 4. `SiteSettings`
`key` | `value`
- `appTitle`: `Bounty Board`
- `themeMode`: `per_user` or `site_wide`
- `defaultThemeId`: `minimal-slate`
- `currencySymbol`: `$`

## 5. `PayoutLogs`
`id` | `taskId` | `userId` | `amount` | `method` | `note` | `paidBy` | `paidAt`
