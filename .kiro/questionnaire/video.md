
# Motivation: 30 seconds
Although online grocery shopping has been growing, there are a few people that still feel left behind.

[iages of seiors]

Not only are these groups vulnerable to injuries traveling to the store. but these can also result in lawsuits for the stores theselves.

[show one image of disability shopping grocery lawsuit.]

So I chose to build a Frankenstein solution—blending the best parts of a physical store: 
which is a helpful store assistant, some social interaction, and lower delivery fees.
Then combined those with an online store experience

[each body part actually shows tech like webrtc, ai and picture of your UI]!!
[ includes a search, cart, and delivery system]
[isert gifs or images of chat room, store assitant, etc. let there be continuity]
[Frankentweisn image]

# Demo 60 seconds
Title: Virtual mart
To narrow the scope of project I've added a few constraints

- Chrome browsers only
- Toronto, San francisco as only supported locations 
- Shared WebRTC room for voice chat and delivery limited to 5 per room
- Rooms are limited to area codes

OSS datasets: 
Health Canada Canadian Nutrient File 2015
Statistics Canada 2021 Census 
US Census 2024

Demo
Keeping those in mind
- The user first sets up a 7+ character username. The fixed site password provided to the judges separately.
- Next we perform a quick mic & sound check.

Land Dashboard - Left, Middle, Right:
After you update addess, your zip code is used to show nearby rooms to join.
- Public Rooms offer users such as seniors in same neighborhood to split and save on delivery fees while also helping the socialize. within 1hr tie
- Delivery fee split is doen at end of the hour based on orders placed in roo.
- Then make sure to click go to store on top left.


Store
- 3 col layout
- Hold to F (2-3 sec) when respondig to AI and then release it when you're done. Order by askign questionns, search udpates autoamtically to show latest products.
- Hold J key (2-3 sec) in the store to activate the live Block Party voice room to socialize with neighbors. Release J key when you don't want to listen or talk in chat roo anyore

Checkout process. 
- You will be charged only at end of hour and fees split betwween orders placed in the roo -> saving delivery fees
- Finally view previous orders in your dashboard.

# Kiro 60 seconds. Rule of 3 everywhere
Kiro: from problem to a live app

Scoping this large project was daunting at first, but kiros features made it easy.

Specs & steering: 
[We mapped out each phase of project using specs mode]
- [show in video] priortiized designing ai chat assistant & webrtc chat room first, followed by wiring ui components, dashboard and finally fixing gaps in our UI.
- What stood out was the analyze reuqiremetns feature which flushed out flaws in our UI UX design and logic.

[A slow reply gets a clear answer, never silence.
8 neighbors clicking Enter at the same moment for a 5-person room: exactly 5 get in.
An allergy change made during a reply is never overwritten.
When the server and browser time limits end a call at the same instant, the shopper still gets a clear message.
A shopper's cart, allergies and chat restore together, never half.
Errors are shown in plain words with a next step.]

Hooks & Property tests:
we the used  property tets hooks for liting typeschecks before deplyingn lvie build
[Priarily used hooks for linting, code checks before deploying code to cloud]
- edge cases: ai store assistant never offers product price that isnt in catalog. allergen warnings, F & J not double firing
The store assistant never offers a product or price that isn't in the catalog.
Every matching allergen is named in the warning.
F and J are never active at the same time.
The cart changes only after "yes".
Neighbors' delivery shares add up to the cent.
- caught 7 bugs
- deploy live gates to make sure all tests like lint were copleted and power agent checks were completed.

MCP & Powers & agents
[show image of actual UI in kiro with all these]
[stood out was ..., MCP were used to automate lot of manual testing like ic, ai chat assistant .]
MCP let Kiro test the live site in the background
- Chrome DevTools MCP: keyboard walks, accessibility checks (Lighthouse 100 on login and setup), console errors, and measuring cut-off text
- Playwright MCP: a fake microphone let it pass microphone Setup and walk the store and checkout.

[cost auditor tools to make sure we didn't go overboard with spending on ai chat & voice fuctionalities]
used to check for any stale websocket webrtc runign i backgriund annd cause billing issues.
Observability MCP: after each deploy, it read how long servers stayed awake and how many voice minutes were used.
- Cost auditor: found 5 leaks our scripts missed. The worst: a Block party call that connected after the tab was hidden stayed open and billed every minute. After the fixes:37 seconds awake in total during testing, and nothing awake afterward.

[i used two others to analyze accessiblity and hackathon requirements]
- Accessibility: the accessibility auditor found 13 problems on pages where an automated scan found none. The Talk panel couldn't be reached by keyboard, focus was lost after "Back to the store" and after removing a cart item, and the arrow keys between cart lines were missing.

[hackathon rules auditor kept each iteration of project in check with rules]
- Competition rules: the rules had requirements to recheck after every edit. Instead of going back and forth, we turned those checks into a power and an agent, so the AI rechecks them after each change. Its last run caught out-of-date numbers in this write-up.

More detail: .kiro/evidence/ in the repo.

# Copyright Trademark
All presentation graphics and slides in the demo video were created under an active paid Canva Pro commercial license—using no stock photos, no editorial photos, no Canva music, and no Canva sound effects, and containing zero third-party trademarks or brand logos. All video voiceover narration was recorded directly by me with no AI voice generation, and all in-app Store Assistant and Block Party audio is captured live from the running Virtual Mart application.