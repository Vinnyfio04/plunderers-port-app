# Project 4.1 Report

## Repository

- Plunderer's Port

#### Link to the repository

- https://github.com/Vinnyfio04/plunderers-port-app

## Recent Commit

- `3ee9219` - Record verified AI interaction integration into main. This records the completed AI interaction and UI changes being brought into main.

## What was completed

- I finalized the decision API and worked through the issues it had with making decisions from screenshots. It can now analyze the chart and give a more complete answer on what the next steps should be.
- Once the API was finalized, I connected it to an automatic paper trading bot. The bot uses the decision API to make decisions while it is active.
- The bot uses paper trading money for now since it is not connected to a broker.
- I ironed out the issues in the chat feature. The UI was not easy to understand at first, so I kept tuning it until it worked how I envisioned.
- I made sure the chatbot had access to the proper materials it needed to answer user questions.
- I also added sample questions for users who are not sure what type of questions to ask.

## Remaining Limitations

- I could not verify the paper trading bot during an open market because the market was closed. It passed all tests and works from a backend perspective.
- I still want to iron out the accuracy of the AI in the application so it can eventually be turned into a full time trading system.
- I also wanted to go further with the pirate theme in the UI.

## Key Design Decisions

- I kept the decision API connected to the chart screenshot and supporting data so it has more context when making a decision.
- I added extra checks before letting the bot act on an AI decision. I wanted it to follow the strategy instead of just accepting any answer.
- I kept the bot's paper trading account separate from manual paper trading so it would not interfere with the user's practice account.
- I kept tuning the chat layout to make it easier to use while keeping the pirate theme. I also gave it the proper information and sample questions to help users get started.

## Verification Results

- During development, I ran the full project checks and the browser SmokeTest. These passed after I worked through the issues that came up. The automated GitHub checks also passed.
- I tested the decision API with saved chart data and actual AI requests. The answers matched what was saved, and unsupported decisions were blocked.
- I tested the paper trading bot with controlled test data to check buying, selling, skipped decisions, account balances, and saved results. These tests passed, but I still need to verify it during an open market.
- I checked the chat with test responses and tested the UI in the browser. This included questions, chart responses, navigation, and the mobile layout.
- The live voice test also passed using generated speech through the actual API. A physical microphone and speaker test still needs to be done.

## Video

- https://drive.google.com/file/d/1pBIQ7UHgrGdxhK6OhfOY6n5v8-JMFahY/view?usp=sharing
