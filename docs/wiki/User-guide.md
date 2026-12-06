# User guide

1. **Where you live.** Type your postcode (CEP) and press *Compute distances*, or click the map. The postcode stays in your browser; it is only sent to ViaCEP and Azure Maps to find the address. Driving distance and time to every school appear in the list and in the school card; *Show route* draws the route.
2. **Filters.** Region (the 28 official SMED regions; their borders and numbers are on the map and can be hidden in the map panel), full-time school, day care, beyond the ferry, classrooms, maximum distance and minimum vacancy chance, minimum household-head income (census tract of the school) and maximum crime level of the school's neighbourhood. From teachers' reports: humane management, refusal of leave days (*abonada*), siding with families (each with All / Avoid bad / Good only) and the HTPC days you can attend; the selected school's card shows the reported levels and a short note. Schools outside the filters stay on the map, faded, and go to the end of the list.
3. **Your criteria.** Set the weights (0 = ignore, 5 = a lot) and press *Rank by my criteria*. Optionally describe what matters in your own words and press *Generate list with AI*: the model starts from the weight-based order and moves schools only when your text justifies it. It never drops a school.
4. **My list.** Every school, from 1st to last. Drag, use the arrows, or type a new position. Search by name or neighbourhood.
5. **Excel.** *Download list as Excel* creates `remocao-sbc-<date>.xlsx` with three sheets: the list, your criteria and the methodology.

Everything you choose is saved in your browser (localStorage) and nothing is sent to a server except the AI request.

## Official vacancies

When Smed publishes the vacancy list, open *I have the official vacancy list*, paste lines like `35012345;2` or `EMEB Name;2` and press *Apply vacancies*. The vacancy chance then uses the real numbers.
