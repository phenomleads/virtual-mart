
At any point below you are supposed to stop and critique my thinking and thoughts, pointers. Do not blindly follow what I say.
I could be wrong or worse silly. If you feel some feature requests are stupid and make no common sense, stop and let me know.
We will always follow an evidence based approach.

1. Fixed login screen with one account and password shared privately with judges.
delay halloween mods to end. lets get 3d stuff first with UI and then voice only mode. then add halloween.

restricted version of google street view for supermarket grocery stores. people can choose aisle. If two shelves they can use camera mouse movement to look at items in shelf.

assets graphics for 3d store and elements need not be ultra-realistic. but at same time we do not want it be to cartoonish.

3 rows for each shelf => real stores have items stacked way above and ususally requires another clerk to lend a hand.

we need to standardize resolution (16:9) as view might get stretched in diff screen sizes. this is desktop app only. some way to restrict resolution on web app ui and prevent stretching.

follow similar step by step marker position style. that has predetermined markers where client can choose to move in only those markers rather than moving randomly everywhere. this is good idea because it limits 3d mvoement and makes MVP easier to achieve sooner.
floor-marker waypoint navigation, step-by-step corridor gliding, static 2D clerk portrait, and persistent right-side dock in our design
im just throwing this out here. do not blindly copy these unless they are relevant: node-based adventure games, VR teleportation locomotion, and grid-based dungeon/shop simulators

for now only we wont have auth. we will just have 1 account that is hardcoded. customer@abc.com. and more idnivudals can join in usign same email and password. we will hardcode this for judges to experience platform. restrict it to 3 users max at same time. so we check if there is another idnivdual logged in with same credentials. if number exceeds 3 we block.

Note kiro crew app bonus prize is different from skeleton crew. 

at each step of way we need to be constantly evaluating against below. These shouldn't be an after thought. Do NOT delay this until last minute. like running typechecks, ci cd, updating adr, prd docs periodically using agents and hooks features of kiro. Select multiple examples for each of below and inform me of how you intend to demonstrate below to show judges that we have fully incorporated below into our project:
"""

* Kiro IDE, CLI, Web, Crew? How did they differ, if you tried multiple? 
* Custom agents: Did you create or use any custom agents? Which Kiro app did you try them in? How did they impact your build?
* Agent hooks: What specific workflows did you automate with Kiro hooks? How did these hooks improve your development process?
* Spec-driven development: How did you structure your spec for Kiro to implement? How did the spec-driven approach improve your development process? How did this compare to vibe coding?
* Steering docs: How did you leverage steering to improve Kiro’s responses? Was there a particular strategy that made the biggest difference?
* MCP: How did extending Kiro’s capabilities help you build your project? What sort of features or workflow improvements did MCP enable that otherwise would have been difficult or impossible?
* Property-based testing (PBT): Did PBT help catch any issues you might have missed with unit tests? What kind of requirements did you enable PBT for?
* Kiro powers: Which powers did you leverage for bundled best practices and expertise in Kiro? Did you use any third-party tooling or integrations you wouldn't have otherwise?

* Potential Impact (20% - 10 points)Does the project make a credible case for solving a real problem for a real audience? Does the solution address that problem based on what’s demonstrated? How useful, intuitive, and accessible is it? Would someone actually use this?
* Technological Implementation (20% - 10 points)How thoroughly and skillfully does the project use Kiro? Was there a thoughtful strategy to AI development? Was a variety of Kiro tools used impactfully? Does the project show a deep understanding of Kiro features? Was there experimentation?
* Design (20% - 10 points)Does the project deliver a complete, coherent product experience, not just a technical proof of concept? Is the design intuitive, polished, and intentional?
* Innovation/Idea (20% - 10 points)How creative and novel is the concept, and does the project differ from existing concepts? Are any unusual technologies or public resources (like datasets) leveraged or combined in a unique way?
* Presentation (20% - 10 points)Does the video clearly demonstrate the project working end-to-end? Does the pitch communicate what problem is solved, who it’s for, and why it matters? Is the overall presentation easy to follow? Is the presentation creative and memorable?

"""


2. Two modes. Audio support will be enabled. Similar to big fish strategy game in 2000s.

Store assistants can be replaced with voice ai and ask questions about catalog etc. uses RAG or just postgres DB with search. we can use cloudflare ai gateway

3. First mode. For non-blind folks. This will be a 3D simulation with simple UI on right the pops up when user right clicks or presses a key next to shelf while looking at it. 

 highlight objects with coupon and discounts on screen.

We will break shelves into cereals etc. we wont complicate each shelf by diving it into what each section from top and bottom contain. Instead we will have similar items placed and when user faces it we highlight shelf and user can click button and UI [Insert image]. UI will show all items clearly in shelf.
shows up on right for user to search items and add to cart.
person can then cancel out of ui and move forward. keep shelf sizes small rather than long.

Pay attention to the colors as some people are sensitive.
Chat rooms. Restrict multiplayer to chat only. We support up to 5 users for now. option to invite friends.
Future bonus if possible: Multiple characters can chat with 

4. Blind. People can use custom voice ai to order food. voice ai warns them of labels and also helps them choose health food. Maybe add some short riddles to earn coupons.

4.1. Bonus if possible. Chat rooms that they can interact with others.

5. Our Bonus goals (not to be confused with competition bonus prizes). THis will be delayed until end.

Delivery. We can ignore delivery and let store manage this on their own. We just need user to confirm their address and system will pair delivery along with rest of their friends splitting delivery fees. Just like trend of friends watching tv show in group, we can invite friends to shop.

Simulator teaches employees (employee training) to arrange and make sure spacing is more accessible to prevent lawsuits.