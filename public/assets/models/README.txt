WRETCHWOOD STATE HOSPITAL — CUSTOM 3D MODELS (.GLB) FOLDER
==========================================================

Store custom 3D `.glb` assets under this directory using the category layout
documented in `/furniture-catalog.html`:

  public/assets/models/furniture/   -> Chairs, beds, desks, cabinets, benches, shelves
  public/assets/models/clinical/    -> IV stands, wheelchairs, ECG carts, trolleys, curtains
  public/assets/models/sanitary/    -> Sinks, toilets, bathtubs, urinals, stall fixtures
  public/assets/models/props/       -> Phones, typewriters, trash bins, planters, bells
  public/assets/models/items/       -> Key pickups, batteries, lore notes
  public/assets/models/media/       -> Framed posters, magazines, corkboards, banners
  public/assets/models/storage/     -> Specimen racks, lockers, plasma fridges, safes
  public/assets/models/industrial/  -> Boilers, drums, switchboards, transformers
  public/assets/models/arch/        -> Doors, radiators, light switches, bulkheads, signs
  public/assets/models/hero/        -> Unique centerpiece props & machinery

MODEL GUIDELINES (THREE.JS / GLB)
---------------------------------
  Units & Axis : 1 unit = 1 meter, Y-Up, +Z Forward
  Pivot/Origin : Bottom-Center (y = 0 at floor contact) for floor props;
                 Back-Center (z = 0) for wall-mounted props
  Textures     : WebP embedded inside `.glb` (256x256–512x512 for standard props,
                 up to 1024x1024 for hero props); keep albedo <= #BDBDBD sRGB
                 so VHS / Night-Vision lighting does not blow out
  Target Budget: ~1,000–1,500 triangles for high-frequency furniture (e.g. chairs)

See `/furniture-catalog.html` (Tabs 3 & 4) for the full 88-asset manifest,
exact dimensions, and required named child nodes.
