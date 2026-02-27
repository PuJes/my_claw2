const { search, SafeSearchType } = require('duck-duck-scrape');

async function searchMap(query) {
    console.log(`Searching map info for: ${query}...`);
    try {
        const searchResults = await search(query, {
            safeSearch: SafeSearchType.STRICT
        });

        if (searchResults.results.length > 0) {
            console.log("--- Map Search Results ---");
            // Take top 3 results that look like map/address info
            searchResults.results.slice(0, 3).forEach((r, i) => {
                console.log(`[${i+1}] Title: ${r.title}`);
                console.log(`    Snippet: ${r.description}`);
                console.log(`    URL: ${r.url}`);
            });
            return true;
        } else {
            console.log("No results found.");
            return false;
        }
    } catch (error) {
        console.error("Search failed:", error.message);
        return false;
    }
}

// Test with a tricky address
searchMap("深圳清风大厦 地址");
