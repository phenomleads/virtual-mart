# Phase 3 add-ons end-to-end checklist (user tests, task 10.7)

Live site: https://virtual-mart.phenomleads.workers.dev. Desktop Chrome on macOS and Windows. Reload any tab opened before today. Note the Toronto time of each block so Durable Object duration and RealtimeKit minutes can be checked afterwards. Mark each line PASS or FAIL with a note.

Before a VoiceOver test on the Mac: turn the Chrome DevTools MCP server (`devtools`) off in Kiro, then quit Chrome (Cmd+Q) and reopen it (PRD01 D68).

## A. Private rooms and 10 km area map (two laptops, three usernames)
1. Laptop 1 (Creator, e.g. `margaret1`), Dashboard: click **Create a private room**.
2. Try a short name (`"ab"`) and click **Create**: refused with `"Room names are 3 to 40 characters."`, values stay in the form, focus moves to **Room name**.
3. Try an invalid postal code (`"W1A 1A1"`) and click **Create**: refused with `"Enter a Canadian postal code like M5V 2T6 or a US ZIP code like 94103."`, focus moves to **Postal or ZIP code**.
4. Try a non-Ontario/California code (`"H2X 1Y4"` or `"10001"`): refused with `"Only Ontario and California postal codes are supported for now."`, focus moves to **Postal or ZIP code**.
5. Try 5 invitees (`"friend01, friend02, friend03, friend04, friend05"`): refused with `"You can invite up to 4 people when you create a room."`, focus moves to **Usernames to invite**.
6. Enter `"Sunny Group"`, `"m4s1c3"` (or `"94103"`), and Laptop 2's username (`"robert12"`) as invitee, then click **Create**:
   - The page announces and speaks `"Private room Sunny Group created. You are in the room."`
   - The card shows `"Sunny Group"`, `"Area M4S 1C3 (10 km)"`, the 10 km SVG map with center pin, N/E/S/W markers and 0–5–10 km scale bar, the 1-hour clock, `"1 of 5 people"`, an **Add a username** field, and **Leave Sunny Group**.
7. On Laptop 1, click **Create a private room** again while `"Sunny Group"` is open: refused with `"You already have a private room open. It ends at <time>."`
8. Sign in with a third username (Outsider, not invited):
   - The card shows only `"Invite only"` and `"Invite only, created by margaret1"`, with no room name, no area, no map, and no Enter button.
9. On Laptop 1, type the third username into **Add a username** on the `"Sunny Group"` card and click **Invite**:
   - The third user is not moved automatically out of any room they are in; reloading their Dashboard now shows the full `"Sunny Group"` card with **Enter Sunny Group** (or **Move to Sunny Group**).
10. Laptop 2 (`robert12`), Dashboard: click **Enter Sunny Group**. Both laptops go to **New order: go to the store**, hold **J**, and talk at the private room's Block party.
11. Dashboard footer shows data credits for Statistics Canada (2021 Census FSA boundary file), Health Canada (Canadian Nutrient File 2015) under the Open Government Licence - Canada, and the US Census Bureau (2024 ZCTA Gazetteer).

## B. Light and dark mode on every page (VoiceOver on macOS, NVDA on Windows)
1. Open `/login` in a fresh browser profile:
   - Opens in **Dark mode** by default (`data-theme="dark"`), with **0 console errors** in DevTools before sign-in (`vm_signed_in` check).
   - Header shows the **Light mode** toggle button (`aria-pressed="false"`).
2. Press **Light mode** on `/login`:
   - Switches immediately without reload to light mode (`data-theme="light"`), button text becomes **Dark mode** (`aria-pressed="true"`), and `"Light mode on"` is announced and spoken once.
3. Sign in and visit `/dashboard`, `/setup`, `/` (Store), and **Go to checkout**:
   - Every page opens in the remembered **Light mode** and has the **Dark mode** / **Light mode** toggle button in its header.
   - Check contrast and non-color state indicators (selected tab, coupon badge, allergen warning border + icon, room status chip) in both Light mode and Dark mode.
4. In the Store, hold **F** and say `"switch to dark mode"`:
   - The assistant switches the page to Dark mode in code (model column shows `none (code)`) and says `"Dark mode on."`
5. Hold **F** and say `"switch to dark mode"` again while Dark mode is already on:
   - The assistant says `"Dark mode is already on"` and changes nothing.

## C. 30-product catalog, 12 coupons, 9 categories, and 12 priority allergens
1. On the Store page, **All products** shows `1 to 6 of 30` across 5 numbered pages (`1`, `2`, `3`, `4`, `5`).
2. Click **Coupons (12)**: shows 12 products with active coupons expiring in early 2027.
3. Search for new products across categories:
   - `"salmon"` -> Wild Sockeye Salmon (`Contains: fish`)
   - `"shrimp"` -> Frozen Peeled Shrimp (`Contains: crustaceans and molluscs`)
   - `"tahini"` -> Roasted Sesame Tahini (`Contains: sesame`)
   - `"mustard"` -> Classic Dijon Mustard (`Contains: mustard`)
   - `"apricots"` -> Dried Apricots (`Contains: sulfites`)
   - `"milk"` -> 2% Milk (still in `"Dairy"`, no ambiguity with Soy Drink or Rice Beverage).

## D. Small store features (Block party link, level meter, bare "yes", "One moment.")
1. Leave any room on the Dashboard, then go to the Store and select the **Block party** tab:
   - The first item after the tab heading is the large gold link **Go to dashboard to select or create a room →**.
   - Clicking it opens `/dashboard?focus=rooms` and moves keyboard focus directly to the **Neighborhood rooms** heading.
2. In the Store, hold **F** (or press the gold microphone) and speak:
   - While recording, `#mic-level` meter and `"Microphone level: good"` / `"low"` / `"silent"` appear and respond to your voice, then disappear as soon as you release **F**.
3. Hold **F** and say `"do you have tomatoes?"` (assistant shows Roma Tomatoes and Cherry Tomatoes with no pending question). Then hold **F** and say just `"yes"`:
   - Answered in code (`none (code)`): asks you to choose Option 1 (Roma Tomatoes) or Option 2 (Cherry Tomatoes) with prices, without changing the cart yet.
4. Hold **F** and say `"do you have spinach?"` (assistant shows 1 product: Baby Spinach). Then hold **F** and say just `"yes"`:
   - Answered in code (`none (code)`): proposes adding 1 of Baby Spinach with its price and `"Say yes or no."`

## E. Microphone selector, permission listener, and Setup page
1. Plug in a USB or Bluetooth headset. Open `/setup`:
   - Initial keyboard focus lands on the `<h1>` (`"Before you shop: check your microphone"`).
   - The **Microphone** dropdown (`#mic-select`) lists `"Default microphone"` and your connected microphones.
   - Choose your headset microphone; record `"Hello Virtual Mart"` (while recording, `#mic-select` is disabled and shows `"Stop talking to change the microphone."`), play it back, and enter the Store.
2. In the Store, verify `#mic-select` under the microphone buttons remembers your chosen headset microphone, and disables while **F** or **J** is active.
3. While on the Store page, revoke microphone permission in Chrome's address bar (**View site information** -> **Microphone** -> **Block**):
   - The Store immediately ends any call/voice chat and redirects to `/setup`, which displays the custom failure drawing and a closed **Technical details** `<details>` disclosure containing the error `<code>`.
