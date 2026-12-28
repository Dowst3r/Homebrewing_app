// This is the single source of truth for the in-app help page and the generated PDF.
// Edit this file when you want to update the help text for a new app version.

export const helpSections = [
    {
        id: 'settings-backups',
        title: 'Storage, colours and updates',
        bodyHtml: `
        <p>Choose where to save when you first open the app. Change this in Settings → Storage.</p>
        <p><strong>Save on this device</strong> keeps a copy in this browser. Back it up before you clear app data or change devices.</p>
        <p><strong>Choose a folder</strong> or <strong>Link an existing file</strong> in desktop Edge or Chrome. The app remembers your choice and saves while open. Tap <strong>Update file</strong> on Home to check now or allow access again. For Jarvis, link mead-helper.json and choose its folder under Storage in Jarvis.</p>
        <p><strong>On iPhone</strong>, open your shared file once. Your lists stay on this device. To get changes from another device, tap <strong>Update file</strong> and choose mead-helper.json in Files. Try Recents first. Safari requires you to select the file each time you refresh.</p>
        <p>After editing, tap <strong>Save to Files</strong> and replace the same file only if nobody else changed it. Wait for it to sync before switching devices. Use Update file to check the saved copy. You can recover your previous lists under Settings → Restore previous copy.</p>
        <p>Choose Light, OLED black, Pretty pink or either of your two personal palettes in Settings.</p>
        <p>Edit a palette using RGB values from 0 to 255, then choose Save and use palette.</p>
        <p>Download a JSON backup to keep your saved databases, recipes and palettes outside the app. Restore replaces saved data with the selected backup.</p>
        <p>Normal updates preserve saved data at the same address. Backups are needed when moving devices or recovering cleared storage. Unsaved forms are not included.</p>
        <p>While online, check for updates. Save your work before applying a downloaded update.</p>
    `,
    },
    {
        id: "mead-recipe",
        title: "Mead Recipe",
        image: "help/images/mead-recipe.png",
        bodyHtml: `
        <p>Use this section to calculate recipe details for your batch of homebrew.</p>
        <ul>
            <li><strong>Batch size (L)</strong>: The batch volume used by the calculation. Honey added later can increase the finished volume.</li>
            <li><strong>Target final gravity (FG)</strong>: The desired gravity after back-sweetening. The recipe assumes fermentation reaches 0.996 first.</li>
            <li><strong>Target ABV (%)</strong>: The estimated alcohol percentage before back-sweetening.</li>
            <li><strong>Honey</strong>: Selected from your Honey Database. Enter its labelled sugar concentration there.</li>
            <li><strong>Biomass yield Yₓₛ (g/g)</strong>: A model assumption for grams of dry yeast biomass per gram of sugar consumed. The default is 0.168 g/g.</li>
            <li><strong>Yeast</strong>: Selected from your Yeast Database.</li>
            <li><strong>Using Fruit?</strong> and <strong>Fruit</strong>: Recorded as notes; fruit sugar is not included in the calculation.</li>
        </ul>
        <div class="help-tip"><strong>Note:</strong> Update the Honey Database so honey mass and cost match what you use.</div>
        <p>The result gives starting gravity and Brix estimates, sugar and honey amounts, water, nutrients and an approximate back-sweetening amount.</p>
        <p>Back-sweetening uses a gravity-based estimate without a yeast-growth allowance. Add honey gradually and re-check gravity. Adding honey can dilute the ABV.</p>
        <img class="help-image" src="help/images/mead-example-output.png" alt="Example recipe output" loading="lazy">
    `,
    },
    {
        id: "abv-calculator",
        title: "ABV Calculator",
        image: "help/images/abv-calculator.png",
        bodyHtml: `
            <p>Use this screen to estimate alcohol percentage from a starting gravity and final gravity reading.</p>
            <ol>
                <li>Enter the original/starting gravity.</li>
                <li>Enter the final gravity.</li>
                <li>Press <strong>Calculate ABV</strong>.</li>
            </ol>
            <p>This is useful when checking the actual strength of a finished batch.</p>
        `,
    },
    {
        id: "fermentation-tracking",
        title: "Fermentation Tracking and Modified Gompertz",
        bodyHtml: `
            <p>Enter your starting SG, one later SG and the elapsed days. Leave both third-reading boxes empty unless you already have a third reading. Count both times from Day 0. For example, 36 hours is 1.5 days.</p>
            <p>Choose both dates for a prediction at a particular time, or leave both blank for graphs only. Each curve shows a model estimate. Larger dots on the SG graphs show your gravity readings. The ABV dots use the starting gravity and each reading. The yeast graph marks the initial yeast mass divided by the batch volume in litres. A flat or rising SG, or one at or below 0.996, cannot give a falling Gompertz curve with this dry limit.</p>
            <p>With two readings, Modified Gompertz assumes no starting delay. A third reading can help estimate that delay. If the curve cannot match all three readings, the tracker labels the result approximate.</p>
            <p>All three models give estimates. The actual brew may finish above or below the assumed dry gravity of 0.996. A graph cannot confirm that fermentation has finished or that the batch is ready to bottle.</p>
        `,
    },
    {
        id: "time-between-dates",
        title: "Time Between Dates",
        image: "help/images/time-between-dates.png",
        bodyHtml: `
            <p>Use this screen to calculate the exact time between two dates and times.</p>
            <p>It is useful for finding the time in decimals for tracking fermentation.</p>
            <p>It can also be used for timing nutrient addition, or how long a batch has been fermenting or aging for.</p>
        `,
    },
    {
        id: "ph-adjustment",
        title: "pH Adjustment",
        image: "help/images/ph-adjustment.png",
        bodyHtml: `
            <p>Use this screen to estimate the amount of an acid or base needed to move from a starting pH to a desired pH.</p>
            <p>The calculation is theoretical, so add chemicals in small steps and re-measure.</p>
            <p>This is not typically required for homebrewing batches, however this may matter to you if you are making a batch for a competition
            <div class="help-tip"><strong>Important:</strong> Real brews are buffered, so the real-world amount may differ from what is calculated here.</div>
        `,
    },
    {
        id: "databases",
        title: "Honey, Yeast and pH Databases",
        image: "help/images/databases.png",
        bodyHtml: `
            <p>The database screens let you customise the ingredients and chemicals used by the calculators.</p>
            <ul>
                <li><strong>Honey Database</strong>: stores the honey name, sugar percentage, bottle price, and bottle mass.</li>
                <li><strong>Yeast Database</strong>: stores the yeast name, nitrogen requirement, packet weight, and packet cost.</li>
                <li><strong>pH Adjuster Database</strong>: stores the acid and base names, whether it is an acid or base, how many ions the molecule releases, the molar mass of the adjuster, and any notes for how it affects flavour.</li>
            </ul>
            <p>The shared file includes these three databases and Saved Recipes, including your notes. Keep it private.</p>
        `,
    },
    {
        id: "saved-recipes",
        title: "Saved Recipes",
        image: "help/images/saved-recipes.png",
        bodyHtml: `
            <p>Use this screen to view recipes you have saved from the Mead Recipe screen or added manually.</p>
            <p>You can export/print individual recipes or all saved recipes as a PDF using the export buttons.</p>
        `,
    },
];
