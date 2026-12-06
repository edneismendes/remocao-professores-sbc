# Vacancy chance

The real number of vacancies per school is only known when the yearly ordinance comes out, so the app estimates a chance from public data.

```
expected openings = teachers × 0.08 × (1.6 beyond the ferry | 1.3 region 26 Estoril/Riacho/Finco | 1) × (1.1 if full-time)
demand            = clamp(1 + 0.35 × z(Inse) + 0.3 [region 7 Centro] − 0.4 [beyond the ferry], 0.4, 2.5)
chance            = 1 − exp(−expected openings ÷ (2.5 × demand))
```

- More teachers means more retirements, leaves and moves, so more openings.
- Remote schools (beyond the Billings ferry, Riacho Grande in region 26) historically see more turnover and less demand.
- Central schools and schools with a higher socioeconomic level attract more requests.

Levels: high ≥ 66%, medium ≥ 40%, low below that.

With the official list: `chance = 1 − exp(−1.2 × vacancies ÷ demand)` (2% when the school has no vacancy).

This is a heuristic for ordering, not a forecast. Tune it in `chance()` in `remocao.js`; pull requests with better evidence (for example past transfer results) are welcome.
