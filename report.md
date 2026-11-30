# Project 4.1 Report

Updated November 29, 2026 to describe application commit `a7e31e4`; the verification dates below identify the actual runs.

## Repository

- Plunderer's Port

#### Link to the repository

- https://github.com/Vinnyfio04/plunderers-port-app

## Recent Commit

- `a7e31e498b704fe78a75edea1e03afd2187212dc` — Refine paper trading and workspace controls

## What was completed

- A working version with a more accurate and organized UI was created. The tools are organized into Workspace sections, all collapsed on refresh, so the chart and controls are easier to understand.
- As of right now, the user can view candles for one minute, five minute, fifteen minute, one hour, and one day intervals. The data path is set up to update live and hold past data for data replay.
- The program reads the current stock information and stores it in the database cache. It then uses the backend files to create the candles and populate the view.
- The indicator system allows the user to create, update and delete SMA indicators and use two of them together to view a basic crossover strategy on the chart.
- A backtesting system was created so the user can test the SMA strategy against frozen saved market data, inspect trades/account performance, reopen saved results and rerun the same dataset independently of the manual paper account.
- A snapshot function is implemented where the AI assistant will suggest what action to take based on the current context of the market snapshot. It uses OpenAI's GPT-6 Luna to analyze the snapshot given by the frontend and propose an advisory action. An independent reviewer and Python rule checks evaluate the same frozen evidence; a model response is not a guaranteed best action.
- There is also a live chat system in place to talk with the AI assistant, ask about the decision rules, and compare a new chart decision with an earlier one.
- A paper trading system was created so the user can practice buying and selling shares without using real money. Each page starts with $100,000 and tracks cash, holdings, transactions and average entry price in memory; refreshing resets them. No manual account is saved. Old stored account records are preserved as an archive, and automatic paper execution is retired.

## Remaining Limitations

- There is still some refinement needed for the paper trading to make it as seamless as possible.
- The indicators need to be refined to make it easier to understand how to activate them. I also want to include some way to make it easier to know what each indicator does, especially for users who are not sure what it means.
- I need to expand the indicators to offer more options.
- The general UI still needs to be improved. I want to create a pirate-themed UI structure, and that needs a lot of refinement and working with the model.
- The general organization of the Workspace panel also needs work since some of the sections could be condensed or redone to make more sense.

- The real regular-session Yahoo source message still needs to be matched through SQLite, the backend WebSocket update and the visible chart. Existing fixture/download evidence does not close that gap.
- The two-way microphone/speaker demonstration is still pending. Assistant assessments use a disclosed hypothetical flat $100,000 reference, not the private manual page account.
- Simulated fills use the latest available close, including cached/stale prices, with no broker spread/fees/depth model. Backtest results do not guarantee future profits.

## Key Design Decisions

- I wanted to change the UI to make it easier to use but also more fun, so I am implementing a pirate theme throughout the application. I still want it to be as readable as possible so users who are not familiar with trading can have an easier time getting familiar with it.
- I may include customizable features later to make the program more complicated but also more useful.
- I chose to store the stock information in the database cache and use the backend files to create the candles before populating the view.
- For the model, I chose GPT-6 Luna because the pricing is strangely low. I need higher computational thinking to analyze the photo very carefully and consider every element of the decision before giving it.
- The AI assistant is used for suggestions and decision support. It does not automatically make a live trade for the user.
- The paper trading needs further refinement to make it more accurate to how TradingView has it. My goal is to make it easier to use and more efficient for the user.
- When loading the data, I implemented a pre-loading system where it loads a set number of candles that the user would need in that moment (most recent ones) and waits for the rest to load after displaying the pre-loaded information.

## Verification Results

- The complete local project check passed all thirteen test groups. This included the production build, backend checks, and the real browser tests for the main features.
- The offline browser SmokeTest passed using the real frontend, backend, browser, and isolated SQLite databases. Stored market history, candle updates, data replay, database persistence, unavailable-feed behavior, and backend reconnect behavior passed using labeled test data.
- The SMA indicators and strategy passed their calculation and browser checks. Creating, updating, using, and deleting indicators were also tested against the chart and saved data.
- The backtesting system passed its backend and browser checks. Saved results, trades, account values, page reloads, retries, and reruns were compared with the database.
- The paper trading system passed its browser and calculation checks. Buying, selling, account limits, transactions, average entry price, errors, mobile layout, and the reset after refreshing were tested without changing the stored production account.
- The AI assistant chat passed the saved decision, rule, comparison, and New chat tests using a test provider. The snapshot feature also passed focused backend and browser checks. One real GPT-6 Luna request completed successfully and matched the saved database record, but the market candles used for that model check were labeled synthetic data.
- The updated Workspace and general layout passed desktop and mobile checks. The sections were tested to make sure they open correctly and return to the collapsed state after refreshing.
- Actual Yahoo history has been matched through the database, backend history response, and visible chart. A new regular-session Yahoo message has not yet been matched through the entire live WebSocket path.
- Live voice chat has not been fully tested because the microphone and speaker hardware check still needs to be completed.
- The published commit also passed [GitHub Actions run 44980418264](https://github.com/Vinnyfio04/plunderers-port-app/actions/runs/44980418264), including the complete checks and artifact upload. It completed November 21 at 10:26 p.m. America/New_York and was confirmed November 29. These are offline-fixture results, not a fresh Yahoo streaming or voice-hardware demonstration.

## Video

- https://drive.google.com/file/d/1MC5ADR_shwtihwTNaznEHRGrsmb9BbQP/view?usp=sharing
