# NLOG viewer design proposal

Keep the 3D scene in view while the user writes a question, checks the SQL or changes the depth scale.

## Review

Chrome measurements on the original layout at commit `d655ca6` used CSS pixels.

| Observation | Effect | Proposed change |
| --- | --- | --- |
| The panel in [style.css](../app/style.css) occupied 369 px at every tested width. | A 390 × 844 viewport left 21 px for the scene. | At 760 px and below, put the map above a scrolling panel. |
| Both query buttons measured 19 px high. | A small target makes repeated actions difficult on a touch screen. | Use buttons at least 40 px high and 44 px on phones. |
| The layer list opened over the scene at startup. | It covered part of the survey area before the user chose a layer. | Keep Layers available through the ArcGIS control. Start with the list closed. |
| Theme, two sliders and a load message preceded the question. The table list appeared above Run query. | The setup controls and reference text separated the user from the query actions. | Put questions and SQL first. Group the depth controls together. Put schema help in a disclosure. |

## Desktop preview

<img src="images/design-light.png" width="720" alt="Light theme with the ArcGIS borehole scene and a six-row summary of gas samples by year">

Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Powered by Esri. The dark theme is available in the viewer.

The query counts the seven gas samples collected since 2000 by year. The original 3D symbols, basemaps and ArcGIS tools stay in place. The map uses 994 of 1,400 px in this view. The wider query panel costs 37 px of map width on this desktop. At 1,024 px the panel takes 370 px.

## Phone comparison

<img src="images/original-phone.png" width="270" alt="Original phone layout during startup. The map controls overlap the panel."> <img src="images/light-phone.png" width="270" alt="Proposed phone layout after loading. The map fills the top of the screen.">

The first image shows the original layout during startup. The second shows the proposal with data loaded. At 390 × 844 px, the scene now occupies 390 × 354 px. Scroll the lower panel to reach the rest of the SQL editor, the results and the sliders. The map stays in view.

## Layout

An overlay would hide survey locations and compete with the ArcGIS controls. The split layout gives the scene its own rectangle. Keep text left aligned. Align the slider values on the right so users can compare settings as they change the scene.

Use a small section mark based on inclined strata. Keep the map as the most detailed part of the interface. Use Avenir Next with a system fallback for labels and a local monospace font for SQL. Use deep marine ink (#142f38), North Sea teal (#00665f), pale water (#eff6f6), slate (#48636b) and white (#ffffff). Reserve the filled button for running the visible SQL. Show the GC1 destination next to the English input.

## Scope

Keep both inputs visible so the user can compare a question with its translation. Keep manual SQL available when GC1 is offline. Use the existing ArcGIS widgets, native HTML controls and CSS. Keep DuckDB-WASM for query execution. The proposal adds no runtime dependency, font download or build step.

Source: NLOG.NL (TNO – Geological Survey of the Netherlands).
