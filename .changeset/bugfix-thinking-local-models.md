---
"@itsaorg/barbarik": patch
---

🐛 Let local models think

- [🐛 Fixed](#-fixed)

#### 🐛 Fixed

- 🐛 `brk models:bench` measured models such as `qwen3:4b` far too low, because it stopped them while they were still thinking. Run it again to get the right numbers
- 🐛 `brk scout` gives such a model enough room to think before it searches
