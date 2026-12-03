# Phase 3 add-ons end-to-end checklist (user tests, task 10.7)

Live site: https://virtual-mart.phenomleads.com. Desktop Chrome on macOS and Windows. Reload any tab opened before today. Note the Toronto time of each block so Durable Object duration and RealtimeKit minutes can be checked afterwards. Mark each line PASS or FAIL with a note.

Before a VoiceOver test on the Mac: turn the Chrome DevTools MCP server (`devtools`) off in Kiro, then quit Chrome (Cmd+Q) and reopen it (PRD01 D68).

## A. Public and private rooms and 10 km area map (two laptops, three usernames; Addendum A items A1-A3)
1. Laptop 1 (Creator, e.g. `margaret1`), Dashboard, **Neighborhood rooms**: **Step 1: Choose a city** switches between **Toronto** and **San Francisco** (arrow keys or Tab, then Enter or Space); the room list shows only that city's rooms, with times in ET for Toronto and PT for San Francisco.
2. Choose **Toronto**, click **Start a room**: **Step 2** is a select of 6 Toronto postal code areas (5 San Francisco ZIP code areas when San Francisco is chosen); **Step 3: Who can join this room?** offers **Public** and **Private (invite only)**.
3. Public room: choose `M5V` in Step 2, keep **Public**, click **Start public room (M5V)**: the room card shows the area name, `"Area M5V (10 km)"`, the 10 km map, and a **Public** chip.
4. 10 km guard: on Laptop 2, choose a Toronto area within 10 km of M5V (for example `M4E`) and **Public**: refused with `"<area> is already open nearby (<n> km away, within 10 km). Enter that room instead."`, and focus moves to the open room's card.
5. Private room, Laptop 1 after leaving the public room: choose **Private (invite only)** in Step 3. Try a short name (`"ab"`): refused with `"Room names are 3 to 40 characters."`, focus moves to **Room name**. Try 5 invitees (`"friend01, friend02, friend03, friend04, friend05"`): refused with `"You can invite up to 4 people when you create a room."`, focus moves to **Usernames to invite**.
6. Enter `"Sunny Group"` and Laptop 2's username (`"robert12"`) as invitee, then click **Start private room**:
   - The card shows `"Sunny Group"`, `"Private room by margaret1 · Area <code> (10 km)"`, the 10 km SVG map with center pin, N/E/S/W markers and 0–5–10 km scale bar, the 1-hour clock, `"1 of 5 people"`, an **Add a username** field, and **Leave Sunny Group**.
7. On Laptop 1, start another private room while `"Sunny Group"` is open: refused with `"You already have a private room open. It ends at <time>."`
8. Sign in with a third username (Outsider, not invited):
   - The card shows only `"Private room"`, `"Invite only"` and `"Invite only, created by margaret1"`, with no room name, no area, no map, and no Enter button.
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
   - On `/dashboard` the toggle is announced to the screen reader only (no spoken voice, `speak={false}`); on the other pages it is announced and spoken (Addendum A item A8).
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
4. Allow the microphone again, then sign out and sign in (returning user with permission granted, Addendum A item A5): Setup is skipped on the way to the store. The **Test microphone** link on the Dashboard and under the Store microphone buttons opens `/setup`.
5. Block party leave (Addendum A item A4): in a room, hold **J**, talk, release: the microphone mutes at once, the Block party call ends about 2 seconds after release, `"Block party off."` is announced and `"block party disabled"` spoken.
