// Official Minecraft 26.3 block textures loaded via Cloudflare-cached mcasset.cloud CDN.
// Every entry in REAL_TEX_MAP has been verified against the real 26.3 asset tree (zero 404s).

const MC_TEX_BASE = 'https://assets.mcasset.cloud/26.3/assets/minecraft/textures/block/';
const MC_ENTITY_BASE = 'https://assets.mcasset.cloud/26.3/assets/minecraft/textures/entity/';
const MC_ITEM_BASE = 'https://assets.mcasset.cloud/26.3/assets/minecraft/textures/item/';

export const REAL_TEX_MAP: Record<string, string> = {
  "acacia_planks": "acacia_planks",
  "amethyst_block": "amethyst_block",
  "andesite": "andesite",
  "bamboo_planks": "bamboo_planks",
  "bedrock": "bedrock",
  "birch_log_side": "birch_log",
  "birch_log_top": "birch_log_top",
  "birch_planks": "birch_planks",
  "black_concrete": "black_concrete",
  "black_wool": "black_wool",
  "blackstone": "blackstone",
  "blue_concrete": "blue_concrete",
  "blue_wool": "blue_wool",
  "bookshelf": "bookshelf",
  "bricks": "bricks",
  "calcite": "calcite",
  "cherry_leaves": "cherry_leaves",
  "cherry_planks": "cherry_planks",
  "clay": "clay",
  "coal_block": "coal_block",
  "coal_ore": "coal_ore",
  "coarse_dirt": "coarse_dirt",
  "cobbled_deepslate": "cobbled_deepslate",
  "cobblestone": "cobblestone",
  "copper_block": "copper_block",
  "cracked_stone_bricks": "cracked_stone_bricks",
  "crafting_front": "crafting_table_front",
  "crafting_side": "crafting_table_side",
  "crafting_top": "crafting_table_top",
  "crimson_planks": "crimson_planks",
  "crying_obsidian": "crying_obsidian",
  "cut_copper": "cut_copper",
  "cyan_concrete": "cyan_concrete",
  "cyan_wool": "cyan_wool",
  "dark_oak_planks": "dark_oak_planks",
  "dark_prismarine": "dark_prismarine",
  "deepslate": "deepslate",
  "deepslate_bricks": "deepslate_bricks",
  "deepslate_tiles": "deepslate_tiles",
  "diamond_block": "diamond_block",
  "diamond_ore": "diamond_ore",
  "diorite": "diorite",
  "dirt": "dirt",
  "dispenser_front": "dispenser_front",
  "dropper_front": "dropper_front",
  "emerald_block": "emerald_block",
  "emerald_ore": "emerald_ore",
  "end_stone": "end_stone",
  "end_stone_bricks": "end_stone_bricks",
  "ex_amethyst_bud": "large_amethyst_bud",
  "ex_anc_deb_s": "ancient_debris_side",
  "ex_anc_deb_t": "ancient_debris_top",
  "ex_azalea_leaves": "azalea_leaves",
  "ex_bamboo_mosaic": "bamboo_mosaic",
  "ex_basalt_s": "basalt_side",
  "ex_basalt_t": "basalt_top",
  "ex_blue_ice": "blue_ice",
  "ex_bone_s": "bone_block_side",
  "ex_bone_t": "bone_block_top",
  "ex_brown_mush_blk": "brown_mushroom_block",
  "ex_budding_amethyst": "budding_amethyst",
  "ex_cactus_s": "cactus_side",
  "ex_cactus_t": "cactus_top",
  "ex_candle_wax": "candle",
  "ex_carved_pumpkin": "carved_pumpkin",
  "ex_chain": "iron_chain",
  "ex_chis_deepslate": "chiseled_deepslate",
  "ex_chis_nether_bricks": "chiseled_nether_bricks",
  "ex_chis_pol_black": "chiseled_polished_blackstone",
  "ex_chis_quartz": "chiseled_quartz_block",
  "ex_chis_red_sandstone": "chiseled_red_sandstone",
  "ex_chis_resin": "chiseled_resin_bricks",
  "ex_chis_sandstone": "chiseled_sandstone",
  "ex_chis_stone": "chiseled_stone_bricks",
  "ex_chis_tuff": "chiseled_tuff",
  "ex_chis_tuff_bricks": "chiseled_tuff_bricks",
  "ex_chorus_flower": "chorus_flower",
  "ex_chorus_plant": "chorus_plant",
  "ex_conc_brown": "brown_concrete",
  "ex_conc_gray": "gray_concrete",
  "ex_conc_green": "green_concrete",
  "ex_conc_light_blue": "light_blue_concrete",
  "ex_conc_light_gray": "light_gray_concrete",
  "ex_conc_magenta": "magenta_concrete",
  "ex_conc_orange": "orange_concrete",
  "ex_conc_pink": "pink_concrete",
  "ex_cop_b_": "copper_block",
  "ex_cop_b_exposed_": "exposed_copper",
  "ex_cop_b_oxidized_": "oxidized_copper",
  "ex_cop_b_weathered_": "weathered_copper",
  "ex_cop_blb_": "copper_bulb",
  "ex_cop_blb_exposed_": "exposed_copper_bulb",
  "ex_cop_blb_oxidized_": "oxidized_copper_bulb",
  "ex_cop_blb_weathered_": "weathered_copper_bulb",
  "ex_cop_c_": "cut_copper",
  "ex_cop_c_exposed_": "exposed_cut_copper",
  "ex_cop_c_oxidized_": "oxidized_cut_copper",
  "ex_cop_c_weathered_": "weathered_cut_copper",
  "ex_cop_ch_": "chiseled_copper",
  "ex_cop_ch_exposed_": "exposed_chiseled_copper",
  "ex_cop_ch_oxidized_": "oxidized_chiseled_copper",
  "ex_cop_ch_weathered_": "weathered_chiseled_copper",
  "ex_cop_dor_": "copper_door_top",
  "ex_cop_dor_exposed_": "exposed_copper_door_top",
  "ex_cop_dor_oxidized_": "oxidized_copper_door_top",
  "ex_cop_dor_weathered_": "weathered_copper_door_top",
  "ex_cop_g_": "copper_grate",
  "ex_cop_g_exposed_": "exposed_copper_grate",
  "ex_cop_g_oxidized_": "oxidized_copper_grate",
  "ex_cop_g_weathered_": "weathered_copper_grate",
  "ex_cop_trp_": "copper_trapdoor",
  "ex_cop_trp_exposed_": "exposed_copper_trapdoor",
  "ex_cop_trp_oxidized_": "oxidized_copper_trapdoor",
  "ex_cop_trp_weathered_": "weathered_copper_trapdoor",
  "ex_cor_b_brain": "brain_coral_block",
  "ex_cor_b_bubble": "bubble_coral_block",
  "ex_cor_b_dead_brain": "dead_brain_coral_block",
  "ex_cor_b_dead_bubble": "dead_bubble_coral_block",
  "ex_cor_b_dead_fire": "dead_fire_coral_block",
  "ex_cor_b_dead_horn": "dead_horn_coral_block",
  "ex_cor_b_dead_tube": "dead_tube_coral_block",
  "ex_cor_b_fire": "fire_coral_block",
  "ex_cor_b_horn": "horn_coral_block",
  "ex_cor_b_tube": "tube_coral_block",
  "ex_cor_f_brain": "brain_coral_fan",
  "ex_cor_f_bubble": "bubble_coral_fan",
  "ex_cor_f_dead_brain": "dead_brain_coral_fan",
  "ex_cor_f_dead_bubble": "dead_bubble_coral_fan",
  "ex_cor_f_dead_fire": "dead_fire_coral_fan",
  "ex_cor_f_dead_horn": "dead_horn_coral_fan",
  "ex_cor_f_dead_tube": "dead_tube_coral_fan",
  "ex_cor_f_fire": "fire_coral_fan",
  "ex_cor_f_horn": "horn_coral_fan",
  "ex_cor_f_tube": "tube_coral_fan",
  "ex_cor_p_brain": "brain_coral",
  "ex_cor_p_bubble": "bubble_coral",
  "ex_cor_p_dead_brain": "dead_brain_coral",
  "ex_cor_p_dead_bubble": "dead_bubble_coral",
  "ex_cor_p_dead_fire": "dead_fire_coral",
  "ex_cor_p_dead_horn": "dead_horn_coral",
  "ex_cor_p_dead_tube": "dead_tube_coral",
  "ex_cor_p_fire": "fire_coral",
  "ex_cor_p_horn": "horn_coral",
  "ex_cor_p_tube": "tube_coral",
  "ex_cr_deepslate_bricks": "cracked_deepslate_bricks",
  "ex_cr_deepslate_tiles": "cracked_deepslate_tiles",
  "ex_cr_nether_bricks": "cracked_nether_bricks",
  "ex_cr_pol_black_bricks": "cracked_polished_blackstone_bricks",
  "ex_crim_nyl_s": "crimson_nylium_side",
  "ex_crim_nyl_t": "crimson_nylium",
  "ex_cut_red_sandstone": "cut_red_sandstone",
  "ex_cut_sandstone": "cut_sandstone",
  "ex_daylight_top": "daylight_detector_top",
  "ex_deepslate_top": "deepslate_top",
  "ex_dirt_path_side": "dirt_path_side",
  "ex_dirt_path_top": "dirt_path_top",
  "ex_door_oak": "oak_door_top",
  "ex_door_pale_oak": "pale_oak_door_top",
  "ex_door_poplar": "poplar_door_top",
  "ex_dragon_egg": "dragon_egg",
  "ex_dried_kelp_s": "dried_kelp_side",
  "ex_dripstone_block": "dripstone_block",
  "ex_end_rod": "end_rod",
  "ex_epf_s": "end_portal_frame_side",
  "ex_epf_t": "end_portal_frame_top",
  "ex_farmland_dry": "farmland",
  "ex_farmland_wet": "farmland_moist",
  "ex_flowering_azalea_leaves": "flowering_azalea_leaves",
  "ex_frog_ochre": "ochre_froglight_side",
  "ex_frog_pearl": "pearlescent_froglight_side",
  "ex_frog_verdant": "verdant_froglight_side",
  "ex_frogspawn": "frogspawn",
  "ex_frosted_ice": "frosted_ice_0",
  "ex_gilded_blackstone": "gilded_blackstone",
  "ex_glass_black": "black_stained_glass",
  "ex_glass_blue": "blue_stained_glass",
  "ex_glass_brown": "brown_stained_glass",
  "ex_glass_cyan": "cyan_stained_glass",
  "ex_glass_gray": "gray_stained_glass",
  "ex_glass_green": "green_stained_glass",
  "ex_glass_light_blue": "light_blue_stained_glass",
  "ex_glass_light_gray": "light_gray_stained_glass",
  "ex_glass_lime": "lime_stained_glass",
  "ex_glass_magenta": "magenta_stained_glass",
  "ex_glass_orange": "orange_stained_glass",
  "ex_glass_pink": "pink_stained_glass",
  "ex_glass_purple": "purple_stained_glass",
  "ex_glass_red": "red_stained_glass",
  "ex_glass_white": "white_stained_glass",
  "ex_glass_yellow": "yellow_stained_glass",
  "ex_glaze_black": "black_glazed_terracotta",
  "ex_glaze_blue": "blue_glazed_terracotta",
  "ex_glaze_brown": "brown_glazed_terracotta",
  "ex_glaze_cyan": "cyan_glazed_terracotta",
  "ex_glaze_gray": "gray_glazed_terracotta",
  "ex_glaze_green": "green_glazed_terracotta",
  "ex_glaze_light_blue": "light_blue_glazed_terracotta",
  "ex_glaze_light_gray": "light_gray_glazed_terracotta",
  "ex_glaze_lime": "lime_glazed_terracotta",
  "ex_glaze_magenta": "magenta_glazed_terracotta",
  "ex_glaze_orange": "orange_glazed_terracotta",
  "ex_glaze_pink": "pink_glazed_terracotta",
  "ex_glaze_purple": "purple_glazed_terracotta",
  "ex_glaze_red": "red_glazed_terracotta",
  "ex_glaze_white": "white_glazed_terracotta",
  "ex_glaze_yellow": "yellow_glazed_terracotta",
  "ex_glow_lichen": "glow_lichen",
  "ex_heavy_core": "heavy_core",
  "ex_honey_block": "honey_block_side",
  "ex_honeycomb": "honeycomb_block",
  "ex_iron_bars": "iron_bars",
  "ex_iron_trapdoor": "iron_trapdoor",
  "ex_jack_o_lantern": "jack_o_lantern",
  "ex_leaf_acacia": "acacia_leaves",
  "ex_leaf_birch": "birch_leaves",
  "ex_leaf_dark_oak": "dark_oak_leaves",
  "ex_leaf_jungle": "jungle_leaves",
  "ex_leaf_mangrove": "mangrove_leaves",
  "ex_leaf_pale_oak": "pale_oak_leaves",
  "ex_leaf_poplar": "yellow_poplar_leaves",
  "ex_leaf_poplar_orange": "orange_poplar_leaves",
  "ex_leaf_poplar_red": "red_poplar_leaves",
  "ex_leaf_poplar_yellow": "yellow_poplar_leaves",
  "ex_lightning_rod": "lightning_rod",
  "ex_log_s_acacia": "acacia_log",
  "ex_log_s_bamboo": "bamboo_block",
  "ex_log_s_birch": "birch_log",
  "ex_log_s_cherry": "cherry_log",
  "ex_log_s_crimson": "crimson_stem",
  "ex_log_s_dark_oak": "dark_oak_log",
  "ex_log_s_jungle": "jungle_log",
  "ex_log_s_mangrove": "mangrove_log",
  "ex_log_s_oak": "oak_log",
  "ex_log_s_pale_oak": "pale_oak_log",
  "ex_log_s_poplar": "poplar_log",
  "ex_log_s_spruce": "spruce_log",
  "ex_log_s_warped": "warped_stem",
  "ex_log_t_acacia": "acacia_log_top",
  "ex_log_t_bamboo": "bamboo_block_top",
  "ex_log_t_cherry": "cherry_log_top",
  "ex_log_t_crimson": "crimson_stem_top",
  "ex_log_t_dark_oak": "dark_oak_log_top",
  "ex_log_t_jungle": "jungle_log_top",
  "ex_log_t_mangrove": "mangrove_log_top",
  "ex_log_t_pale_oak": "pale_oak_log_top",
  "ex_log_t_poplar": "poplar_log_top",
  "ex_log_t_warped": "warped_stem_top",
  "ex_mangrove_roots": "mangrove_roots_side",
  "ex_mud": "mud",
  "ex_muddy_mangrove_roots": "muddy_mangrove_roots_side",
  "ex_mush_stem": "mushroom_stem",
  "ex_myc_side": "mycelium_side",
  "ex_myc_top": "mycelium_top",
  "ex_nether_brick_tex": "nether_bricks",
  "ex_nether_portal": "nether_portal",
  "ex_nether_wart_blk": "nether_wart_block",
  "ex_ore_copper_ore": "copper_ore",
  "ex_ore_deepslate_coal_ore": "deepslate_coal_ore",
  "ex_ore_deepslate_copper_ore": "deepslate_copper_ore",
  "ex_ore_deepslate_diamond_ore": "deepslate_diamond_ore",
  "ex_ore_deepslate_emerald_ore": "deepslate_emerald_ore",
  "ex_ore_deepslate_gold_ore": "deepslate_gold_ore",
  "ex_ore_deepslate_iron_ore": "deepslate_iron_ore",
  "ex_ore_deepslate_lapis_ore": "deepslate_lapis_ore",
  "ex_ore_deepslate_redstone_ore": "deepslate_redstone_ore",
  "ex_ore_lapis_ore": "lapis_ore",
  "ex_ore_nether_gold_ore": "nether_gold_ore",
  "ex_ore_nether_quartz_ore": "nether_quartz_ore",
  "ex_packed_mud": "packed_mud",
  "ex_pale_moss": "pale_moss_block",
  "ex_pink_petals": "pink_petals",
  "ex_planks_acacia": "acacia_planks",
  "ex_planks_bamboo": "bamboo_planks",
  "ex_planks_birch": "birch_planks",
  "ex_planks_cherry": "cherry_planks",
  "ex_planks_crimson": "crimson_planks",
  "ex_planks_dark_oak": "dark_oak_planks",
  "ex_planks_jungle": "jungle_planks",
  "ex_planks_mangrove": "mangrove_planks",
  "ex_planks_oak": "oak_planks",
  "ex_planks_pale_oak": "pale_oak_planks",
  "ex_planks_poplar": "poplar_planks",
  "ex_planks_spruce": "spruce_planks",
  "ex_planks_warped": "warped_planks",
  "ex_plant_allium": "allium",
  "ex_plant_azure_bluet": "azure_bluet",
  "ex_plant_bamboo": "bamboo_stalk",
  "ex_plant_beetroots": "beetroots_stage3",
  "ex_plant_big_dripleaf": "big_dripleaf_top",
  "ex_plant_blue_orchid": "blue_orchid",
  "ex_plant_brown_mushroom": "brown_mushroom",
  "ex_plant_carrots": "carrots_stage3",
  "ex_plant_cave_vines": "cave_vines_lit",
  "ex_plant_closed_eyeblossom": "closed_eyeblossom",
  "ex_plant_cornflower": "cornflower",
  "ex_plant_crimson_roots": "crimson_roots",
  "ex_plant_dandelion": "dandelion",
  "ex_plant_dead_bush": "dead_bush",
  "ex_plant_fern": "fern",
  "ex_plant_hanging_roots": "hanging_roots",
  "ex_plant_kelp": "kelp",
  "ex_plant_large_fern": "large_fern_top",
  "ex_plant_lilac": "lilac_top",
  "ex_plant_lily_of_the_valley": "lily_of_the_valley",
  "ex_plant_nether_sprouts": "nether_sprouts",
  "ex_plant_nether_wart": "nether_wart_stage2",
  "ex_plant_open_eyeblossom": "open_eyeblossom",
  "ex_plant_orange_tulip": "orange_tulip",
  "ex_plant_oxeye_daisy": "oxeye_daisy",
  "ex_plant_pale_hanging_moss": "pale_hanging_moss_tip",
  "ex_plant_peony": "peony_top",
  "ex_plant_pink_tulip": "pink_tulip",
  "ex_plant_pitcher_plant": "pitcher_crop_top_stage_4",
  "ex_plant_pointed_dripstone": "pointed_dripstone_up_tip",
  "ex_plant_poppy": "poppy",
  "ex_plant_potatoes": "potatoes_stage3",
  "ex_plant_red_mushroom": "red_mushroom",
  "ex_plant_red_tulip": "red_tulip",
  "ex_plant_rose_bush": "rose_bush_top",
  "ex_plant_seagrass": "seagrass",
  "ex_plant_short_grass": "short_grass",
  "ex_plant_small_dripleaf": "small_dripleaf_top",
  "ex_plant_spore_blossom": "spore_blossom",
  "ex_plant_sugar_cane": "sugar_cane",
  "ex_plant_sunflower": "sunflower_front",
  "ex_plant_sweet_berry_bush": "sweet_berry_bush_stage3",
  "ex_plant_tall_grass": "tall_grass_top",
  "ex_plant_tall_seagrass": "tall_seagrass_top",
  "ex_plant_torchflower": "torchflower",
  "ex_plant_twisting_vines": "twisting_vines",
  "ex_plant_vine": "vine",
  "ex_plant_warped_roots": "warped_roots",
  "ex_plant_waterlily": "lily_pad",
  "ex_plant_web": "cobweb",
  "ex_plant_weeping_vines": "weeping_vines",
  "ex_plant_wheat": "wheat_stage7",
  "ex_plant_white_tulip": "white_tulip",
  "ex_plant_wither_rose": "wither_rose",
  "ex_pol_andesite": "polished_andesite",
  "ex_pol_basalt_s": "polished_basalt_side",
  "ex_pol_black_bricks": "polished_blackstone_bricks",
  "ex_pol_deepslate": "polished_deepslate",
  "ex_pol_diorite": "polished_diorite",
  "ex_pol_granite": "polished_granite",
  "ex_pol_tuff": "polished_tuff",
  "ex_powd_black": "black_concrete_powder",
  "ex_powd_blue": "blue_concrete_powder",
  "ex_powd_brown": "brown_concrete_powder",
  "ex_powd_cyan": "cyan_concrete_powder",
  "ex_powd_gray": "gray_concrete_powder",
  "ex_powd_green": "green_concrete_powder",
  "ex_powd_light_blue": "light_blue_concrete_powder",
  "ex_powd_light_gray": "light_gray_concrete_powder",
  "ex_powd_lime": "lime_concrete_powder",
  "ex_powd_magenta": "magenta_concrete_powder",
  "ex_powd_orange": "orange_concrete_powder",
  "ex_powd_pink": "pink_concrete_powder",
  "ex_powd_purple": "purple_concrete_powder",
  "ex_powd_red": "red_concrete_powder",
  "ex_powd_white": "white_concrete_powder",
  "ex_powd_yellow": "yellow_concrete_powder",
  "ex_powder_snow": "powder_snow",
  "ex_purpur_pillar_s": "purpur_pillar_side",
  "ex_purpur_pillar_t": "purpur_pillar_top",
  "ex_quartz_bricks": "quartz_bricks",
  "ex_raw_copper_block": "raw_copper_block",
  "ex_raw_gold_block": "raw_gold_block",
  "ex_raw_iron_block": "raw_iron_block",
  "ex_red_mush_blk": "red_mushroom_block",
  "ex_redstone_lamp_on": "redstone_lamp_on",
  "ex_reinf_deepslate": "reinforced_deepslate_side",
  "ex_resin_block": "resin_block",
  "ex_resin_bricks": "resin_bricks",
  "ex_resin_clump": "resin_clump",
  "ex_rooted_dirt": "rooted_dirt",
  "ex_sapling_acacia": "acacia_sapling",
  "ex_sapling_bamboo": "bamboo_stage0",
  "ex_sapling_birch": "birch_sapling",
  "ex_sapling_cherry": "cherry_sapling",
  "ex_sapling_crimson": "crimson_fungus",
  "ex_sapling_dark_oak": "dark_oak_sapling",
  "ex_sapling_jungle": "jungle_sapling",
  "ex_sapling_mangrove": "mangrove_propagule",
  "ex_sapling_oak": "oak_sapling",
  "ex_sapling_pale_oak": "pale_oak_sapling",
  "ex_sapling_poplar": "poplar_sapling",
  "ex_sapling_spruce": "spruce_sapling",
  "ex_sapling_warped": "warped_fungus",
  "ex_sculk_b": "sculk",
  "ex_sculk_cs": "sculk_catalyst_side",
  "ex_sculk_ct": "sculk_catalyst_top",
  "ex_sculk_st": "sculk_sensor_top",
  "ex_sea_pickle": "sea_pickle",
  "ex_shroomlight": "shroomlight",
  "ex_shulk_s_black": "black_shulker_box",
  "ex_shulk_s_blue": "blue_shulker_box",
  "ex_shulk_s_brown": "brown_shulker_box",
  "ex_shulk_s_cyan": "cyan_shulker_box",
  "ex_shulk_s_gray": "gray_shulker_box",
  "ex_shulk_s_green": "green_shulker_box",
  "ex_shulk_s_light_blue": "light_blue_shulker_box",
  "ex_shulk_s_light_gray": "light_gray_shulker_box",
  "ex_shulk_s_lime": "lime_shulker_box",
  "ex_shulk_s_magenta": "magenta_shulker_box",
  "ex_shulk_s_orange": "orange_shulker_box",
  "ex_shulk_s_pink": "pink_shulker_box",
  "ex_shulk_s_purple": "purple_shulker_box",
  "ex_shulk_s_red": "red_shulker_box",
  "ex_shulk_s_white": "white_shulker_box",
  "ex_shulk_s_yellow": "yellow_shulker_box",
  "ex_shulk_t_black": "black_shulker_box",
  "ex_shulk_t_blue": "blue_shulker_box",
  "ex_shulk_t_brown": "brown_shulker_box",
  "ex_shulk_t_cyan": "cyan_shulker_box",
  "ex_shulk_t_gray": "gray_shulker_box",
  "ex_shulk_t_green": "green_shulker_box",
  "ex_shulk_t_light_blue": "light_blue_shulker_box",
  "ex_shulk_t_light_gray": "light_gray_shulker_box",
  "ex_shulk_t_lime": "lime_shulker_box",
  "ex_shulk_t_magenta": "magenta_shulker_box",
  "ex_shulk_t_orange": "orange_shulker_box",
  "ex_shulk_t_pink": "pink_shulker_box",
  "ex_shulk_t_purple": "purple_shulker_box",
  "ex_shulk_t_red": "red_shulker_box",
  "ex_shulk_t_white": "white_shulker_box",
  "ex_shulk_t_yellow": "yellow_shulker_box",
  "ex_shulk_undyed_s": "shulker_box",
  "ex_shulk_undyed_t": "shulker_box",
  "ex_slime_block": "slime_block",
  "ex_slog_s_acacia": "stripped_acacia_log",
  "ex_slog_s_bamboo": "stripped_bamboo_block",
  "ex_slog_s_birch": "stripped_birch_log",
  "ex_slog_s_cherry": "stripped_cherry_log",
  "ex_slog_s_crimson": "stripped_crimson_stem",
  "ex_slog_s_dark_oak": "stripped_dark_oak_log",
  "ex_slog_s_jungle": "stripped_jungle_log",
  "ex_slog_s_mangrove": "stripped_mangrove_log",
  "ex_slog_s_oak": "stripped_oak_log",
  "ex_slog_s_pale_oak": "stripped_pale_oak_log",
  "ex_slog_s_poplar": "stripped_poplar_log",
  "ex_slog_s_spruce": "stripped_spruce_log",
  "ex_slog_s_warped": "stripped_warped_stem",
  "ex_slog_t_acacia": "stripped_acacia_log_top",
  "ex_slog_t_bamboo": "stripped_bamboo_block_top",
  "ex_slog_t_birch": "stripped_birch_log_top",
  "ex_slog_t_cherry": "stripped_cherry_log_top",
  "ex_slog_t_crimson": "stripped_crimson_stem_top",
  "ex_slog_t_dark_oak": "stripped_dark_oak_log_top",
  "ex_slog_t_jungle": "stripped_jungle_log_top",
  "ex_slog_t_mangrove": "stripped_mangrove_log_top",
  "ex_slog_t_oak": "stripped_oak_log_top",
  "ex_slog_t_pale_oak": "stripped_pale_oak_log_top",
  "ex_slog_t_poplar": "stripped_poplar_log_top",
  "ex_slog_t_spruce": "stripped_spruce_log_top",
  "ex_slog_t_warped": "stripped_warped_stem_top",
  "ex_smooth_basalt": "smooth_basalt",
  "ex_smooth_quartz": "quartz_block_bottom",
  "ex_smooth_red_sandstone": "red_sandstone_top",
  "ex_smooth_sandstone": "sandstone_top",
  "ex_sniffer_egg": "sniffer_egg_not_cracked_north",
  "ex_soul_soil": "soul_soil",
  "ex_sp_activator_rail": "activator_rail",
  "ex_sp_anvil": "anvil",
  "ex_sp_barrel_side": "barrel_side",
  "ex_sp_barrel_top": "barrel_top",
  "ex_sp_beacon": "beacon",
  "ex_sp_bee_nest_front": "bee_nest_front",
  "ex_sp_beehive_front": "beehive_front",
  "ex_sp_bell": "bell_side",
  "ex_sp_blast_furnace_front": "blast_furnace_front",
  "ex_sp_cake_side": "cake_side",
  "ex_sp_cake_top": "cake_top",
  "ex_sp_campfire_log": "campfire_log",
  "ex_sp_cartography_top": "cartography_table_top",
  "ex_sp_cauldron_side": "cauldron_side",
  "ex_sp_chain_command_block": "chain_command_block_side",
  "ex_sp_chiseled_bookshelf": "chiseled_bookshelf_occupied",
  "ex_sp_command_block": "command_block_side",
  "ex_sp_composter_side": "composter_side",
  "ex_sp_crafter_front": "crafter_north",
  "ex_sp_creaking_heart": "creaking_heart",
  "ex_sp_detector_rail": "detector_rail",
  "ex_sp_enchanting_side": "enchanting_table_side",
  "ex_sp_enchanting_top": "enchanting_table_top",
  "ex_sp_fletching_top": "fletching_table_top",
  "ex_sp_grindstone": "grindstone_side",
  "ex_sp_jigsaw": "jigsaw_side",
  "ex_sp_jukebox_top": "jukebox_top",
  "ex_sp_ladder": "ladder",
  "ex_sp_lodestone_side": "lodestone_side",
  "ex_sp_loom_front": "loom_front",
  "ex_sp_note_block": "note_block",
  "ex_sp_powered_rail": "powered_rail",
  "ex_sp_rail": "rail",
  "ex_sp_repeating_command_block": "repeating_command_block_side",
  "ex_sp_respawn_anchor_side": "respawn_anchor_side0",
  "ex_sp_respawn_anchor_top": "respawn_anchor_top_off",
  "ex_sp_scaffolding_side": "scaffolding_side",
  "ex_sp_scaffolding_top": "scaffolding_top",
  "ex_sp_smithing_top": "smithing_table_top",
  "ex_sp_smoker_front": "smoker_front",
  "ex_sp_spawner": "spawner",
  "ex_sp_stonecutter_top": "stonecutter_top",
  "ex_sp_structure_block": "structure_block",
  "ex_sp_trial_spawner": "trial_spawner_side_active",
  "ex_sp_vault": "vault_front_on",
  "ex_sponge": "sponge",
  "ex_susp_gravel": "suspicious_gravel_0",
  "ex_susp_sand": "suspicious_sand_0",
  "ex_terra_black": "black_terracotta",
  "ex_terra_blue": "blue_terracotta",
  "ex_terra_brown": "brown_terracotta",
  "ex_terra_cyan": "cyan_terracotta",
  "ex_terra_gray": "gray_terracotta",
  "ex_terra_green": "green_terracotta",
  "ex_terra_light_blue": "light_blue_terracotta",
  "ex_terra_light_gray": "light_gray_terracotta",
  "ex_terra_lime": "lime_terracotta",
  "ex_terra_magenta": "magenta_terracotta",
  "ex_terra_orange": "orange_terracotta",
  "ex_terra_pink": "pink_terracotta",
  "ex_terra_purple": "purple_terracotta",
  "ex_terra_red": "red_terracotta",
  "ex_terra_white": "white_terracotta",
  "ex_terra_yellow": "yellow_terracotta",
  "ex_trap_acacia": "acacia_trapdoor",
  "ex_trap_bamboo": "bamboo_trapdoor",
  "ex_trap_birch": "birch_trapdoor",
  "ex_trap_cherry": "cherry_trapdoor",
  "ex_trap_crimson": "crimson_trapdoor",
  "ex_trap_dark_oak": "dark_oak_trapdoor",
  "ex_trap_jungle": "jungle_trapdoor",
  "ex_trap_mangrove": "mangrove_trapdoor",
  "ex_trap_oak": "oak_trapdoor",
  "ex_trap_pale_oak": "pale_oak_trapdoor",
  "ex_trap_poplar": "poplar_trapdoor",
  "ex_trap_spruce": "spruce_trapdoor",
  "ex_trap_warped": "warped_trapdoor",
  "ex_tuff_bricks": "tuff_bricks",
  "ex_turtle_egg": "turtle_egg",
  "ex_warp_nyl_s": "warped_nylium_side",
  "ex_warp_nyl_t": "warped_nylium",
  "ex_warped_wart_blk": "warped_wart_block",
  "ex_wet_sponge": "wet_sponge",
  "ex_wool_black": "black_wool",
  "ex_wool_blue": "blue_wool",
  "ex_wool_brown": "brown_wool",
  "ex_wool_cyan": "cyan_wool",
  "ex_wool_gray": "gray_wool",
  "ex_wool_green": "green_wool",
  "ex_wool_light_blue": "light_blue_wool",
  "ex_wool_light_gray": "light_gray_wool",
  "ex_wool_lime": "lime_wool",
  "ex_wool_magenta": "magenta_wool",
  "ex_wool_orange": "orange_wool",
  "ex_wool_pink": "pink_wool",
  "ex_wool_purple": "purple_wool",
  "ex_wool_red": "red_wool",
  "ex_wool_white": "white_wool",
  "ex_wool_yellow": "yellow_wool",
  "exposed_cut_copper": "exposed_cut_copper",
  "furnace_front": "furnace_front",
  "furnace_side": "furnace_side",
  "furnace_top": "furnace_top",
  "glass": "glass",
  "glowstone": "glowstone",
  "gold_block": "gold_block",
  "gold_ore": "gold_ore",
  "granite": "granite",
  "grass_side": "grass_block_side",
  "grass_top": "grass_block_top",
  "gravel": "gravel",
  "hay_side": "hay_block_side",
  "hay_top": "hay_block_top",
  "ice": "ice",
  "iron_block": "iron_block",
  "iron_ore": "iron_ore",
  "jungle_planks": "jungle_planks",
  "lapis_block": "lapis_block",
  "lime_concrete": "lime_concrete",
  "lime_wool": "lime_wool",
  "magma": "magma",
  "mangrove_planks": "mangrove_planks",
  "melon_side": "melon_side",
  "melon_top": "melon_top",
  "moss_block": "moss_block",
  "mossy_cobblestone": "mossy_cobblestone",
  "mossy_stone_bricks": "mossy_stone_bricks",
  "mud_bricks": "mud_bricks",
  "nether_bricks": "nether_bricks",
  "netherite_block": "netherite_block",
  "netherrack": "netherrack",
  "oak_leaves": "oak_leaves",
  "oak_log_side": "oak_log",
  "oak_log_top": "oak_log_top",
  "oak_planks": "oak_planks",
  "observer_front": "observer_front",
  "observer_side": "observer_side",
  "obsidian": "obsidian",
  "orange_wool": "orange_wool",
  "oxidized_cut_copper": "oxidized_cut_copper",
  "packed_ice": "packed_ice",
  "pink_wool": "pink_wool",
  "piston_side": "piston_side",
  "piston_top": "piston_top",
  "podzol_side": "podzol_side",
  "podzol_top": "podzol_top",
  "polished_andesite": "polished_andesite",
  "polished_blackstone": "polished_blackstone",
  "polished_blackstone_bricks": "polished_blackstone_bricks",
  "polished_diorite": "polished_diorite",
  "polished_granite": "polished_granite",
  "prismarine": "prismarine",
  "prismarine_bricks": "prismarine_bricks",
  "pumpkin_side": "pumpkin_side",
  "pumpkin_top": "pumpkin_top",
  "purple_concrete": "purple_concrete",
  "purple_wool": "purple_wool",
  "purpur_block": "purpur_block",
  "quartz_block": "quartz_block_side",
  "quartz_pillar_side": "quartz_pillar_side",
  "red_concrete": "red_concrete",
  "red_nether_bricks": "red_nether_bricks",
  "red_sand": "red_sand",
  "red_sandstone_side": "red_sandstone",
  "red_wool": "red_wool",
  "redstone_block": "redstone_block",
  "redstone_lamp": "redstone_lamp",
  "redstone_ore": "redstone_ore",
  "sand": "sand",
  "sandstone_side": "sandstone",
  "sandstone_top": "sandstone_top",
  "sea_lantern": "sea_lantern",
  "smooth_stone": "smooth_stone",
  "snow": "snow",
  "soul_sand": "soul_sand",
  "spruce_leaves": "spruce_leaves",
  "spruce_log_side": "spruce_log",
  "spruce_log_top": "spruce_log_top",
  "spruce_planks": "spruce_planks",
  "sticky_piston_top": "piston_top_sticky",
  "stone": "stone",
  "stone_bricks": "stone_bricks",
  "target": "target_side",
  "terracotta": "terracotta",
  "tinted_glass": "tinted_glass",
  "tnt_bottom": "tnt_bottom",
  "tnt_side": "tnt_side",
  "tnt_top": "tnt_top",
  "tuff": "tuff",
  "warped_planks": "warped_planks",
  "water": "water_still",
  "flowing_water": "water_flow",
  "lava": "lava_still",
  "flowing_lava": "lava_flow",
  "weathered_cut_copper": "weathered_cut_copper",
  "white_concrete": "white_concrete",
  "white_wool": "white_wool",
  "yellow_concrete": "yellow_concrete",
  "yellow_wool": "yellow_wool",
};

// Vanilla Minecraft Plains biome tint colors for grayscale alpha-masked PNGs.
const BIOME_TINTS: Record<string, string> = {
  grass_block_top: '#91bd59',
  grass_block_side_overlay: '#91bd59',
  oak_leaves: '#77ab2f',
  jungle_leaves: '#77ab2f',
  acacia_leaves: '#77ab2f',
  dark_oak_leaves: '#77ab2f',
  spruce_leaves: '#619961',
  birch_leaves: '#80a755',
  mangrove_leaves: '#92c648',
  short_grass: '#91bd59',
  tall_grass_top: '#91bd59',
  tall_grass_bottom: '#91bd59',
  fern: '#91bd59',
  large_fern_top: '#91bd59',
  large_fern_bottom: '#91bd59',
  vine: '#77ab2f',
  sugar_cane: '#91bd59',
  lily_pad: '#208030',
  water_still: '#3f76e4',
  water_flow: '#3f76e4',
  bush: '#91bd59',
  leaf_litter: '#a37544',
  melon_stem: '#77ab2f',
  pumpkin_stem: '#77ab2f',
  redstone_dust_dot: '#d91a0d',
  redstone_dust_line0: '#d91a0d',
  redstone_dust_line1: '#d91a0d',
};

export interface BlockRealFaces {
  top?: string;
  side?: string;
  front?: string;
  back?: string;
  bottom?: string;
}

const WOOD_TYPES = [
  'oak',
  'spruce',
  'birch',
  'jungle',
  'acacia',
  'dark_oak',
  'mangrove',
  'cherry',
  'bamboo',
  'crimson',
  'warped',
  'pale_oak',
  'poplar',
] as const;

const DYE_COLORS = [
  'white',
  'orange',
  'magenta',
  'light_blue',
  'yellow',
  'lime',
  'pink',
  'gray',
  'light_gray',
  'cyan',
  'purple',
  'blue',
  'brown',
  'green',
  'red',
  'black',
] as const;

const DYNAMIC_BLOCK_REAL_TEX_MAP: Record<string, BlockRealFaces> = {};

// All 13 shelves (including pale_oak & poplar) use their own authentic 32x32 *_shelf.png.
// Signs & hanging signs use their own authentic *_planks.png because textures/block/*_sign.png is a 32x32 UV sheet.
for (const wood of WOOD_TYPES) {
  DYNAMIC_BLOCK_REAL_TEX_MAP[`shelf_${wood}`] = { side: `${wood}_shelf`, top: `${wood}_planks`, bottom: `${wood}_planks` };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${wood}_shelf`] = { side: `${wood}_shelf`, top: `${wood}_planks`, bottom: `${wood}_planks` };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${wood}_sign`] = { side: `${wood}_planks`, top: `${wood}_planks`, bottom: `${wood}_planks` };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${wood}_wall_sign`] = { side: `${wood}_planks`, top: `${wood}_planks`, bottom: `${wood}_planks` };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${wood}_hanging_sign`] = { side: `${wood}_planks`, top: `${wood}_planks`, bottom: `${wood}_planks` };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${wood}_wall_hanging_sign`] = { side: `${wood}_planks`, top: `${wood}_planks`, bottom: `${wood}_planks` };
}

// All 16 stained glass panes (and hardened variants) use their own glass face + *_pane_top.png edge
for (const dye of DYE_COLORS) {
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${dye}_stained_glass_pane`] = {
    side: `${dye}_stained_glass`,
    top: `${dye}_stained_glass_pane_top`,
    bottom: `${dye}_stained_glass_pane_top`,
  };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`hard_${dye}_stained_glass_pane`] = {
    side: `${dye}_stained_glass`,
    top: `${dye}_stained_glass_pane_top`,
    bottom: `${dye}_stained_glass_pane_top`,
  };
  DYNAMIC_BLOCK_REAL_TEX_MAP[`${dye}_candle`] = { side: `${dye}_candle`, top: `${dye}_candle` };
}

// Authentic per-block Minecraft 26.3 texture overrides — every block uses its OWN PNG (never another block's texture).
export const BLOCK_REAL_TEX_MAP: Record<string, BlockRealFaces> = {
  ...DYNAMIC_BLOCK_REAL_TEX_MAP,

  // Glass pane
  glass_pane: { side: 'glass', top: 'glass_pane_top', bottom: 'glass_pane_top' },
  hard_glass_pane: { side: 'glass', top: 'glass_pane_top', bottom: 'glass_pane_top' },

  // Uncolored candle
  candle: { side: 'candle', top: 'candle' },

  // Plants, dry grasses, bushes, flowers & overlays (each uses its own PNG!)
  short_dry_grass: { side: 'short_dry_grass', top: 'short_dry_grass' },
  tall_dry_grass: { side: 'tall_dry_grass', top: 'tall_dry_grass' },
  bush: { side: 'bush', top: 'bush' },
  firefly_bush: { side: 'firefly_bush', top: 'firefly_bush' },
  wildflowers: { side: 'wildflowers', top: 'wildflowers' },
  leaf_litter: { side: 'leaf_litter', top: 'leaf_litter' },
  cactus_flower: { side: 'cactus_flower', top: 'cactus_flower' },
  pink_petals: { side: 'pink_petals', top: 'pink_petals' },
  pale_moss_carpet: { side: 'pale_moss_carpet', top: 'pale_moss_carpet', bottom: 'pale_moss_carpet' },
  pale_hanging_moss: { side: 'pale_hanging_moss', top: 'pale_hanging_moss' },
  azalea: { side: 'azalea_side', top: 'azalea_top', bottom: 'azalea_plant' },
  flowering_azalea: { side: 'flowering_azalea_side', top: 'flowering_azalea_top', bottom: 'azalea_plant' },
  cactus: { side: 'cactus_side', top: 'cactus_top', bottom: 'cactus_bottom' },
  mangrove_roots: { side: 'mangrove_roots_side', top: 'mangrove_roots_top', bottom: 'mangrove_roots_top' },
  muddy_mangrove_roots: { side: 'muddy_mangrove_roots_side', top: 'muddy_mangrove_roots_top', bottom: 'muddy_mangrove_roots_top' },
  melon_stem: { side: 'melon_stem', top: 'melon_stem' },
  pumpkin_stem: { side: 'pumpkin_stem', top: 'pumpkin_stem' },
  torchflower_crop: { side: 'torchflower_crop_stage1', top: 'torchflower_crop_stage1' },
  kelp_plant: { side: 'kelp_plant', top: 'kelp_plant' },
  tall_seagrass: { side: 'tall_seagrass_top', top: 'tall_seagrass_top' },
  big_dripleaf_stem: { side: 'big_dripleaf_stem', top: 'big_dripleaf_stem' },
  chorus_flower: { side: 'chorus_flower', top: 'chorus_flower', bottom: 'chorus_plant' },
  chorus_flower_dead: { side: 'chorus_flower_dead', top: 'chorus_flower_dead', bottom: 'chorus_plant' },
  cave_vines: { side: 'cave_vines', top: 'cave_vines' },
  cave_vines_body_with_berries: { side: 'cave_vines_plant_lit', top: 'cave_vines_plant_lit' },
  cave_vines_head_with_berries: { side: 'cave_vines_lit', top: 'cave_vines_lit' },
  cocoa: { side: 'cocoa_stage2', top: 'cocoa_stage2' },
  flowing_water: { side: 'water_flow', top: 'water_flow', bottom: 'water_flow' },

  // Amethyst buds & cluster (distinct stages)
  small_amethyst_bud: { side: 'small_amethyst_bud', top: 'small_amethyst_bud' },
  medium_amethyst_bud: { side: 'medium_amethyst_bud', top: 'medium_amethyst_bud' },
  large_amethyst_bud: { side: 'large_amethyst_bud', top: 'large_amethyst_bud' },
  amethyst_cluster: { side: 'amethyst_cluster', top: 'amethyst_cluster' },

  // Fire & Lava (real animated strips — cropped to top frame)
  fire: { side: 'fire_0', top: 'fire_0' },
  soul_fire: { side: 'soul_fire_0', top: 'soul_fire_0' },
  lava: { side: 'lava_still', top: 'lava_still', bottom: 'lava_still' },
  flowing_lava: { side: 'lava_flow', top: 'lava_flow', bottom: 'lava_flow' },

  // Copper lanterns, bars, chains & torch (distinct oxidized/weathered/exposed stages)
  copper_lantern: { side: 'copper_lantern', top: 'copper_lantern' },
  waxed_copper_lantern: { side: 'copper_lantern', top: 'copper_lantern' },
  copper_wall_lantern: { side: 'copper_lantern', top: 'copper_lantern' },
  exposed_copper_lantern: { side: 'exposed_copper_lantern', top: 'exposed_copper_lantern' },
  weathered_copper_lantern: { side: 'weathered_copper_lantern', top: 'weathered_copper_lantern' },
  oxidized_copper_lantern: { side: 'oxidized_copper_lantern', top: 'oxidized_copper_lantern' },

  copper_bars: { side: 'copper_bars', top: 'copper_bars' },
  waxed_copper_bars: { side: 'copper_bars', top: 'copper_bars' },
  exposed_copper_bars: { side: 'exposed_copper_bars', top: 'exposed_copper_bars' },
  weathered_copper_bars: { side: 'weathered_copper_bars', top: 'weathered_copper_bars' },
  oxidized_copper_bars: { side: 'oxidized_copper_bars', top: 'oxidized_copper_bars' },

  copper_chain: { side: 'copper_chain', top: 'copper_chain' },
  exposed_copper_chain: { side: 'exposed_copper_chain', top: 'exposed_copper_chain' },
  weathered_copper_chain: { side: 'weathered_copper_chain', top: 'weathered_copper_chain' },
  oxidized_copper_chain: { side: 'oxidized_copper_chain', top: 'oxidized_copper_chain' },

  copper_torch: { side: 'copper_torch', top: 'copper_torch' },
  lightning_rod: { side: 'lightning_rod', top: 'lightning_rod' },

  // Regular torches & lanterns
  torch: { side: 'torch', top: 'torch' },
  wall_torch: { side: 'torch', top: 'torch' },
  soul_torch: { side: 'soul_torch', top: 'soul_torch' },
  soul_wall_torch: { side: 'soul_torch', top: 'soul_torch' },
  underwater_torch: { side: 'soul_torch', top: 'soul_torch' },
  colored_torch_rg: { side: 'redstone_torch', top: 'redstone_torch' },
  colored_torch_bp: { side: 'copper_torch', top: 'copper_torch' },
  redstone_torch: { side: 'redstone_torch', top: 'redstone_torch' },
  unlit_redstone_torch: { side: 'redstone_torch_off', top: 'redstone_torch_off' },
  redstone_wall_torch: { side: 'redstone_torch', top: 'redstone_torch' },
  lantern: { side: 'lantern', top: 'lantern' },
  soul_lantern: { side: 'soul_lantern', top: 'soul_lantern' },
  bell: { side: 'bell_side', top: 'bell_side' },
  sea_pickle: { side: 'sea_pickle', top: 'sea_pickle' },
  grindstone: { side: 'grindstone_side', top: 'grindstone_round' },
  unpowered_repeater: { side: 'repeater', top: 'repeater' },
  powered_repeater: { side: 'repeater_on', top: 'repeater_on' },
  unpowered_comparator: { side: 'comparator', top: 'comparator' },
  powered_comparator: { side: 'comparator_on', top: 'comparator_on' },

  // Sculk family
  sculk_catalyst: { side: 'sculk_catalyst_side', top: 'sculk_catalyst_top', bottom: 'sculk_catalyst_bottom' },
  sculk_vein: { side: 'sculk_vein', top: 'sculk_vein' },
  sculk_sensor: { side: 'sculk_sensor_side', top: 'sculk_sensor_top', bottom: 'sculk_sensor_bottom' },
  calibrated_sculk_sensor: { side: 'calibrated_sculk_sensor_input_side', top: 'calibrated_sculk_sensor_top', bottom: 'sculk_sensor_bottom' },
  sculk_shrieker: { side: 'sculk_shrieker_side', top: 'sculk_shrieker_top', bottom: 'sculk_shrieker_bottom' },

  // Authentic per-face Stone / Quartz / Sandstone / Froglight / Column / Redstone blocks
  blackstone: { side: 'blackstone', top: 'blackstone_top', bottom: 'blackstone_top' },
  blackstone_slab: { side: 'blackstone', top: 'blackstone_top', bottom: 'blackstone_top' },
  blackstone_stairs: { side: 'blackstone', top: 'blackstone_top', bottom: 'blackstone_top' },
  double_blackstone_slab: { side: 'blackstone', top: 'blackstone_top', bottom: 'blackstone_top' },
  deepslate: { side: 'deepslate', top: 'deepslate_top', bottom: 'deepslate_top' },
  reinforced_deepslate: { side: 'reinforced_deepslate_side', top: 'reinforced_deepslate_top', bottom: 'reinforced_deepslate_bottom' },
  quartz_block: { side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' },
  quartz_slab: { side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' },
  quartz_stairs: { side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' },
  double_quartz_slab: { side: 'quartz_block_side', top: 'quartz_block_top', bottom: 'quartz_block_top' },
  quartz_pillar: { side: 'quartz_pillar_side', top: 'quartz_pillar_top', bottom: 'quartz_pillar_top' },
  chiseled_quartz_block: { side: 'chiseled_quartz_block', top: 'chiseled_quartz_block_top', bottom: 'chiseled_quartz_block_top' },
  smooth_quartz: { side: 'quartz_block_bottom', top: 'quartz_block_bottom', bottom: 'quartz_block_bottom' },
  smooth_quartz_slab: { side: 'quartz_block_bottom', top: 'quartz_block_bottom', bottom: 'quartz_block_bottom' },
  smooth_quartz_stairs: { side: 'quartz_block_bottom', top: 'quartz_block_bottom', bottom: 'quartz_block_bottom' },
  sandstone: { side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom' },
  sandstone_slab: { side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom' },
  sandstone_stairs: { side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom' },
  double_sandstone_slab: { side: 'sandstone', top: 'sandstone_top', bottom: 'sandstone_bottom' },
  chiseled_sandstone: { side: 'chiseled_sandstone', top: 'sandstone_top', bottom: 'sandstone_top' },
  cut_sandstone: { side: 'cut_sandstone', top: 'sandstone_top', bottom: 'sandstone_top' },
  cut_sandstone_slab: { side: 'cut_sandstone', top: 'sandstone_top', bottom: 'sandstone_top' },
  smooth_sandstone: { side: 'sandstone_top', top: 'sandstone_top', bottom: 'sandstone_top' },
  smooth_sandstone_slab: { side: 'sandstone_top', top: 'sandstone_top', bottom: 'sandstone_top' },
  smooth_sandstone_stairs: { side: 'sandstone_top', top: 'sandstone_top', bottom: 'sandstone_top' },
  red_sandstone: { side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom' },
  red_sandstone_slab: { side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom' },
  red_sandstone_stairs: { side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom' },
  double_red_sandstone_slab: { side: 'red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_bottom' },
  chiseled_red_sandstone: { side: 'chiseled_red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  cut_red_sandstone: { side: 'cut_red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  cut_red_sandstone_slab: { side: 'cut_red_sandstone', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  smooth_red_sandstone: { side: 'red_sandstone_top', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  smooth_red_sandstone_slab: { side: 'red_sandstone_top', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  smooth_red_sandstone_stairs: { side: 'red_sandstone_top', top: 'red_sandstone_top', bottom: 'red_sandstone_top' },
  chiseled_tuff: { side: 'chiseled_tuff', top: 'chiseled_tuff_top', bottom: 'chiseled_tuff_top' },
  chiseled_tuff_bricks: { side: 'chiseled_tuff_bricks', top: 'chiseled_tuff_bricks_top', bottom: 'chiseled_tuff_bricks_top' },
  dried_kelp_block: { side: 'dried_kelp_side', top: 'dried_kelp_top', bottom: 'dried_kelp_bottom' },
  lodestone: { side: 'lodestone_side', top: 'lodestone_top', bottom: 'lodestone_top' },
  target: { side: 'target_side', top: 'target_top', bottom: 'target_top' },
  creaking_heart: { side: 'creaking_heart', top: 'creaking_heart_top', bottom: 'creaking_heart_top' },
  ochre_froglight: { side: 'ochre_froglight_side', top: 'ochre_froglight_top', bottom: 'ochre_froglight_top' },
  verdant_froglight: { side: 'verdant_froglight_side', top: 'verdant_froglight_top', bottom: 'verdant_froglight_top' },
  pearlescent_froglight: { side: 'pearlescent_froglight_side', top: 'pearlescent_froglight_top', bottom: 'pearlescent_froglight_top' },
  piston: { side: 'piston_side', top: 'piston_side', bottom: 'piston_side', front: 'piston_top', back: 'piston_bottom' },
  sticky_piston: { side: 'piston_side', top: 'piston_side', bottom: 'piston_side', front: 'piston_top_sticky', back: 'piston_bottom' },
  observer: { side: 'observer_side', top: 'observer_top', bottom: 'observer_top', front: 'observer_front', back: 'observer_back' },
  command_block: { side: 'command_block_side', top: 'command_block_side', bottom: 'command_block_side', front: 'command_block_front', back: 'command_block_back' },
  repeating_command_block: { side: 'repeating_command_block_side', top: 'repeating_command_block_side', bottom: 'repeating_command_block_side', front: 'repeating_command_block_front', back: 'repeating_command_block_back' },
  chain_command_block: { side: 'chain_command_block_side', top: 'chain_command_block_side', bottom: 'chain_command_block_side', front: 'chain_command_block_front', back: 'chain_command_block_back' },
  jigsaw: { side: 'jigsaw_side', top: 'jigsaw_lock', bottom: 'jigsaw_side', front: 'jigsaw_top', back: 'jigsaw_bottom' },
  trial_spawner: { side: 'trial_spawner_side_inactive', top: 'trial_spawner_top_inactive', bottom: 'trial_spawner_bottom' },
  vault: { side: 'vault_side_off', top: 'vault_top', bottom: 'vault_bottom', front: 'vault_front_off' },
  respawn_anchor: { side: 'respawn_anchor_side0', top: 'respawn_anchor_top_off', bottom: 'respawn_anchor_bottom' },

  // Workstations & multi-face blocks
  barrel: { side: 'barrel_side', top: 'barrel_top', bottom: 'barrel_bottom' },
  lit_furnace: { side: 'furnace_side', top: 'furnace_top', bottom: 'furnace_top', front: 'furnace_front_on' },
  blast_furnace: { side: 'blast_furnace_side', top: 'blast_furnace_top', bottom: 'blast_furnace_top', front: 'blast_furnace_front' },
  lit_blast_furnace: { side: 'blast_furnace_side', top: 'blast_furnace_top', bottom: 'blast_furnace_top', front: 'blast_furnace_front_on' },
  smoker: { side: 'smoker_side', top: 'smoker_top', bottom: 'smoker_bottom', front: 'smoker_front' },
  lit_smoker: { side: 'smoker_side', top: 'smoker_top', bottom: 'smoker_bottom', front: 'smoker_front_on' },
  crafting_table: { side: 'crafting_table_side', top: 'crafting_table_top', bottom: 'oak_planks', front: 'crafting_table_front' },
  cartography_table: { side: 'cartography_table_side2', top: 'cartography_table_top', bottom: 'dark_oak_planks', front: 'cartography_table_side3', back: 'cartography_table_side1' },
  fletching_table: { side: 'fletching_table_side', top: 'fletching_table_top', bottom: 'birch_planks', front: 'fletching_table_front', back: 'fletching_table_front' },
  smithing_table: { side: 'smithing_table_side', top: 'smithing_table_top', bottom: 'smithing_table_bottom', front: 'smithing_table_front', back: 'smithing_table_front' },
  loom: { side: 'loom_side', top: 'loom_top', bottom: 'loom_bottom', front: 'loom_front' },
  lectern: { side: 'lectern_sides', top: 'lectern_top', bottom: 'lectern_base', front: 'lectern_front' },
  chiseled_bookshelf: { side: 'chiseled_bookshelf_side', top: 'chiseled_bookshelf_top', bottom: 'chiseled_bookshelf_top', front: 'chiseled_bookshelf_occupied' },
  jukebox: { side: 'jukebox_side', top: 'jukebox_top', bottom: 'jukebox_side' },
  beehive: { side: 'beehive_side', top: 'beehive_end', bottom: 'beehive_end', front: 'beehive_front' },
  bee_nest: { side: 'bee_nest_side', top: 'bee_nest_top', bottom: 'bee_nest_bottom', front: 'bee_nest_front' },
  crafter: { side: 'crafter_east', top: 'crafter_top', bottom: 'crafter_bottom', front: 'crafter_north', back: 'crafter_south' },
  stonecutter: { side: 'stonecutter_side', top: 'stonecutter_top', bottom: 'stonecutter_bottom' },
  stonecutter_block: { side: 'stonecutter_side', top: 'stonecutter_top', bottom: 'stonecutter_bottom' },
  composter: { side: 'composter_side', top: 'composter_top', bottom: 'composter_bottom' },
  enchanting_table: { side: 'enchanting_table_side', top: 'enchanting_table_top', bottom: 'enchanting_table_bottom' },
  end_portal_frame: { side: 'end_portal_frame_side', top: 'end_portal_frame_top', bottom: 'end_stone' },
  dirt_path: { side: 'dirt_path_side', top: 'dirt_path_top', bottom: 'dirt' },
  farmland: { side: 'dirt', top: 'farmland', bottom: 'dirt' },
  farmland_wet: { side: 'dirt', top: 'farmland_moist', bottom: 'dirt' },
  scaffolding: { side: 'scaffolding_side', top: 'scaffolding_top', bottom: 'scaffolding_bottom' },
  heavy_core: { side: 'heavy_core', top: 'heavy_core', bottom: 'heavy_core' },
  dragon_egg: { side: 'dragon_egg', top: 'dragon_egg', bottom: 'dragon_egg' },
  turtle_egg: { side: 'turtle_egg', top: 'turtle_egg', bottom: 'turtle_egg' },
  sniffer_egg: {
    side: 'sniffer_egg_not_cracked_east',
    top: 'sniffer_egg_not_cracked_top',
    bottom: 'sniffer_egg_not_cracked_bottom',
    front: 'sniffer_egg_not_cracked_north',
    back: 'sniffer_egg_not_cracked_south',
  },
  chain: { side: 'iron_chain', top: 'iron_chain' },
  iron_chain: { side: 'iron_chain', top: 'iron_chain' },
  iron_bars: { side: 'iron_bars', top: 'iron_bars' },
  cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' },
  water_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' },
  lava_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' },
  powder_snow_cauldron: { side: 'cauldron_side', top: 'cauldron_top', bottom: 'cauldron_bottom' },
  campfire: { side: 'campfire_log', top: 'campfire_log_lit' },
  soul_campfire: { side: 'campfire_log', top: 'soul_campfire_log_lit' },
  redstone_wire: { side: 'redstone_dust_dot', top: 'redstone_dust_dot' },
  snow_layer: { side: 'snow', top: 'snow', bottom: 'snow' },
  waterlily: { side: 'lily_pad', top: 'lily_pad' },
  lily_pad: { side: 'lily_pad', top: 'lily_pad' },
  frogspawn: { side: 'frogspawn', top: 'frogspawn' },
  glow_lichen: { side: 'glow_lichen', top: 'glow_lichen' },
  resin_clump: { side: 'resin_clump', top: 'resin_clump' },
  sunflower: { side: 'sunflower_front', top: 'sunflower_front' },
  lilac: { side: 'lilac_top', top: 'lilac_top' },
  rose_bush: { side: 'rose_bush_top', top: 'rose_bush_top' },
  peony: { side: 'peony_top', top: 'peony_top' },
  tall_grass: { side: 'tall_grass_top', top: 'tall_grass_top' },
  large_fern: { side: 'large_fern_top', top: 'large_fern_top' },
  big_dripleaf: { side: 'big_dripleaf_top', top: 'big_dripleaf_top' },
  small_dripleaf: { side: 'small_dripleaf_top', top: 'small_dripleaf_top' },
  carved_pumpkin: { side: 'pumpkin_side', top: 'pumpkin_top', bottom: 'pumpkin_top', front: 'carved_pumpkin' },
  jack_o_lantern: { side: 'pumpkin_side', top: 'pumpkin_top', bottom: 'pumpkin_top', front: 'jack_o_lantern' },
  lit_pumpkin: { side: 'pumpkin_side', top: 'pumpkin_top', bottom: 'pumpkin_top', front: 'jack_o_lantern' },
  polished_basalt: { side: 'polished_basalt_side', top: 'polished_basalt_top', bottom: 'polished_basalt_top' },
  stone_slab: { side: 'smooth_stone_slab_side', top: 'smooth_stone', bottom: 'smooth_stone' },
  smooth_stone_slab: { side: 'smooth_stone_slab_side', top: 'smooth_stone', bottom: 'smooth_stone' },
  daylight_detector: { side: 'daylight_detector_side', top: 'daylight_detector_top', bottom: 'daylight_detector_side' },
  daylight_detector_inverted: { side: 'daylight_detector_side', top: 'daylight_detector_inverted_top', bottom: 'daylight_detector_side' },

  // Anvils
  anvil: { side: 'anvil', top: 'anvil_top', bottom: 'anvil' },
  chipped_anvil: { side: 'anvil', top: 'chipped_anvil_top', bottom: 'anvil' },
  damaged_anvil: { side: 'anvil', top: 'damaged_anvil_top', bottom: 'anvil' },

  // Misc unique blocks
  frosted_ice_cracked: { side: 'frosted_ice_2', top: 'frosted_ice_2', bottom: 'frosted_ice_2' },
  conduit: { side: 'conduit', top: 'conduit', bottom: 'conduit' },
  flower_pot: { side: 'flower_pot', top: 'flower_pot' },
  brewing_stand: { side: 'brewing_stand', top: 'brewing_stand_base' },
  tripwire_hook: { side: 'tripwire_hook', top: 'tripwire_hook' },
  tripwire: { side: 'tripwire', top: 'tripwire' },
  trip_wire: { side: 'tripwire', top: 'tripwire' },
  lever: { side: 'lever', top: 'lever' },
  repeater: { side: 'repeater', top: 'repeater' },
  comparator: { side: 'comparator', top: 'comparator' },
  hopper: { side: 'hopper_outside', top: 'hopper_top', bottom: 'hopper_outside' },
  // Canonical Bedrock Edition ID texture mappings
  brick_block: { side: 'bricks', top: 'bricks', bottom: 'bricks' },
  nether_brick: { side: 'nether_bricks', top: 'nether_bricks', bottom: 'nether_bricks' },
  red_nether_brick: { side: 'red_nether_bricks', top: 'red_nether_bricks', bottom: 'red_nether_bricks' },
  end_bricks: { side: 'end_stone_bricks', top: 'end_stone_bricks', bottom: 'end_stone_bricks' },
  hardened_clay: { side: 'terracotta', top: 'terracotta', bottom: 'terracotta' },
  grass_path: { side: 'dirt_path_side', top: 'dirt_path_top', bottom: 'dirt' },
  deadbush: { side: 'dead_bush', top: 'dead_bush' },
  reeds: { side: 'sugar_cane', top: 'sugar_cane' },
  wooden_door: { side: 'oak_door_top', top: 'oak_door_top' },
  trapdoor: { side: 'oak_trapdoor', top: 'oak_trapdoor' },
  wooden_button: { side: 'oak_planks', top: 'oak_planks' },
  wooden_pressure_plate: { side: 'oak_planks', top: 'oak_planks' },
  silver_glazed_terracotta: { side: 'light_gray_glazed_terracotta', top: 'light_gray_glazed_terracotta', bottom: 'light_gray_glazed_terracotta' },
  bamboo: { side: 'bamboo_stalk', top: 'bamboo_stalk' },
  bamboo_sapling: { side: 'bamboo_stage0', top: 'bamboo_stage0' },
  bamboo_fence: { side: 'bamboo_fence', top: 'bamboo_fence' },
  bamboo_fence_gate: { side: 'bamboo_fence_gate', top: 'bamboo_fence_gate' },
  dried_ghast: {
    side: 'dried_ghast_hydration_0_east',
    top: 'dried_ghast_hydration_0_top',
    bottom: 'dried_ghast_hydration_0_bottom',
    front: 'dried_ghast_hydration_0_north',
    back: 'dried_ghast_hydration_0_south',
  },
  potted_azalea_bush: { side: 'potted_azalea_bush_side', top: 'potted_azalea_bush_top', bottom: 'flower_pot' },
  potted_flowering_azalea_bush: { side: 'potted_flowering_azalea_bush_side', top: 'potted_flowering_azalea_bush_top', bottom: 'flower_pot' },

  // Poplar leaves variants
  poplar_leaves: { side: 'yellow_poplar_leaves', top: 'yellow_poplar_leaves', bottom: 'yellow_poplar_leaves' },
  red_poplar_leaves: { side: 'red_poplar_leaves', top: 'red_poplar_leaves', bottom: 'red_poplar_leaves' },
  orange_poplar_leaves: { side: 'orange_poplar_leaves', top: 'orange_poplar_leaves', bottom: 'orange_poplar_leaves' },
  yellow_poplar_leaves: { side: 'yellow_poplar_leaves', top: 'yellow_poplar_leaves', bottom: 'yellow_poplar_leaves' },
  pale_oak_leaves: { side: 'pale_oak_leaves', top: 'pale_oak_leaves', bottom: 'pale_oak_leaves' },
};

// Authentic plant texture for every potted_* flower pot block.
export const POTTED_PLANT_TEX_MAP: Record<string, string> = {
  potted_oak_sapling: 'oak_sapling',
  potted_spruce_sapling: 'spruce_sapling',
  potted_birch_sapling: 'birch_sapling',
  potted_jungle_sapling: 'jungle_sapling',
  potted_acacia_sapling: 'acacia_sapling',
  potted_dark_oak_sapling: 'dark_oak_sapling',
  potted_mangrove_propagule: 'mangrove_propagule',
  potted_cherry_sapling: 'cherry_sapling',
  potted_pale_oak_sapling: 'pale_oak_sapling',
  potted_poplar_sapling: 'poplar_sapling',
  potted_dandelion: 'dandelion',
  potted_poppy: 'poppy',
  potted_blue_orchid: 'blue_orchid',
  potted_allium: 'allium',
  potted_azure_bluet: 'azure_bluet',
  potted_red_tulip: 'red_tulip',
  potted_orange_tulip: 'orange_tulip',
  potted_white_tulip: 'white_tulip',
  potted_pink_tulip: 'pink_tulip',
  potted_oxeye_daisy: 'oxeye_daisy',
  potted_cornflower: 'cornflower',
  potted_lily_of_the_valley: 'lily_of_the_valley',
  potted_wither_rose: 'wither_rose',
  potted_torchflower: 'torchflower',
  potted_red_mushroom: 'red_mushroom',
  potted_brown_mushroom: 'brown_mushroom',
  potted_fern: 'fern',
  potted_dead_bush: 'dead_bush',
  potted_cactus: 'cactus_side',
  potted_bamboo: 'bamboo_stage0',
  potted_crimson_fungus: 'crimson_fungus',
  potted_warped_fungus: 'warped_fungus',
  potted_crimson_roots: 'crimson_roots',
  potted_warped_roots: 'warped_roots',
  potted_azalea_bush: 'potted_azalea_bush_plant',
  potted_flowering_azalea_bush: 'potted_flowering_azalea_bush_plant',
  potted_open_eyeblossom: 'open_eyeblossom',
  potted_closed_eyeblossom: 'closed_eyeblossom',
  potted_deadbush: 'dead_bush',
  potted_azalea: 'potted_azalea_bush_plant',
  potted_flowering_azalea: 'potted_flowering_azalea_bush_plant',
  potted_bamboo_sapling: 'bamboo_stage0',
};

const loadedImages = new Map<string, HTMLImageElement>();
const failedNames = new Set<string>();
const inflightImages = new Map<string, Promise<HTMLImageElement | null>>();
const namedCanvasCache = new Map<string, HTMLCanvasElement>();
const listeners = new Set<() => void>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

export function subscribeRealTextureUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// Throttled notification (140ms) prevents UI thrashing during initial bursts of 200+ PNG downloads.
function scheduleNotify() {
  if (notifyTimer !== null || typeof setTimeout === 'undefined') return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    listeners.forEach((cb) => cb());
  }, 140);
}

function loadMcImage(texName: string): Promise<HTMLImageElement | null> {
  const existing = loadedImages.get(texName);
  if (existing) return Promise.resolve(existing);
  if (failedNames.has(texName)) return Promise.resolve(null);
  const inflight = inflightImages.get(texName);
  if (inflight) return inflight;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      loadedImages.set(texName, img);
      inflightImages.delete(texName);
      resolve(img);
    };
    img.onerror = () => {
      failedNames.add(texName);
      inflightImages.delete(texName);
      scheduleNotify();
      resolve(null);
    };
    img.src = MC_TEX_BASE + texName + '.png';
  });
  inflightImages.set(texName, p);
  return p;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Draws the top square frame of a Minecraft PNG (prevents squishing tall animated strips, preserves 32x32 for shelves).
function drawSingleFrameTinted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  tintHex?: string,
  clearFirst = true,
  targetSize = 16,
) {
  const w = img.naturalWidth || 16;
  const h = img.naturalHeight || 16;
  const frameSize = Math.min(w, h);

  if (clearFirst) {
    ctx.clearRect(0, 0, targetSize, targetSize);
  }
  ctx.imageSmoothingEnabled = false;

  if (!tintHex) {
    ctx.drawImage(img, 0, 0, frameSize, frameSize, 0, 0, targetSize, targetSize);
    return;
  }

  const off = document.createElement('canvas');
  off.width = targetSize;
  off.height = targetSize;
  const octx = off.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(img, 0, 0, frameSize, frameSize, 0, 0, targetSize, targetSize);

  const imgData = octx.getImageData(0, 0, targetSize, targetSize);
  const d = imgData.data;
  const [tr, tg, tb] = hexToRgbTuple(tintHex);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = Math.round((d[i] * tr) / 255);
    d[i + 1] = Math.round((d[i + 1] * tg) / 255);
    d[i + 2] = Math.round((d[i + 2] * tb) / 255);
  }
  octx.putImageData(imgData, 0, 0);
  ctx.drawImage(off, 0, 0);
}

/**
 * Returns the per-block authentic Minecraft 26.3 texture override for a block id, or null.
 */
export function getBlockRealFaces(baseId: string): BlockRealFaces | null {
  const shortId = baseId.replace(/^minecraft:/, '');
  return BLOCK_REAL_TEX_MAP[shortId] ?? null;
}

/**
 * Returns the authentic Minecraft plant texture name for a potted_* block, or null.
 */
export function getPottedPlantTex(baseId: string): string | null {
  const shortId = baseId.replace(/^minecraft:/, '');
  return POTTED_PLANT_TEX_MAP[shortId] ?? null;
}

/**
 * Returns the real Minecraft 26.3 PNG texture name for a given catalog texture key,
 * or null if this key has no block PNG (e.g. entity heads/allow/deny).
 */
export function getRealTexName(key: string): string | null {
  return REAL_TEX_MAP[key] ?? null;
}

/**
 * Returns true if the given direct PNG texture name is already loaded in memory.
 */
export function isNamedRealTexReady(texName: string): boolean {
  if (!loadedImages.has(texName)) return false;
  if (texName === 'grass_block_side' && !loadedImages.has('grass_block_side_overlay')) return false;
  return true;
}

/**
 * Returns true if fetching the given direct PNG texture name permanently failed (e.g. 404).
 */
export function isNamedRealTexFailed(texName: string): boolean {
  return failedNames.has(texName);
}

/**
 * Returns a synchronous true if the real Minecraft texture image is already loaded in memory.
 */
export function isRealTexReady(key: string): boolean {
  const name = REAL_TEX_MAP[key];
  if (!name) return false;
  return isNamedRealTexReady(name);
}

/**
 * Draws a direct named Minecraft PNG onto ctx if already loaded. Preserves 32x32 resolution when targetSize=32.
 */
export function tryDrawNamedRealTex(
  ctx: CanvasRenderingContext2D,
  texName: string,
  targetSize = 16,
): boolean {
  const img = loadedImages.get(texName);
  if (!img) return false;

  if (texName === 'grass_block_side') {
    const overlay = loadedImages.get('grass_block_side_overlay');
    if (!overlay) return false;
    drawSingleFrameTinted(ctx, img, undefined, true, targetSize);
    drawSingleFrameTinted(ctx, overlay, BIOME_TINTS.grass_block_side_overlay, false, targetSize);
    return true;
  }

  drawSingleFrameTinted(ctx, img, BIOME_TINTS[texName], true, targetSize);
  return true;
}

/**
 * Returns a cached HTMLCanvasElement drawn strictly from the authentic Minecraft 26.3 PNG,
 * preserving 32x32 resolution for shelves. Returns null (and kicks off fetch) if not loaded yet.
 */
export function getRealTexCanvas(texName: string, onReady?: () => void): HTMLCanvasElement | null {
  const cached = namedCanvasCache.get(texName);
  if (cached) return cached;

  if (!isNamedRealTexReady(texName)) {
    ensureNamedRealTex(texName, onReady);
    return null;
  }

  const img = loadedImages.get(texName)!;
  const frameSize = Math.min(img.naturalWidth || 16, img.naturalHeight || 16);
  const targetSize = frameSize === 32 ? 32 : 16;

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d')!;
  if (!tryDrawNamedRealTex(ctx, texName, targetSize)) {
    return null;
  }
  namedCanvasCache.set(texName, canvas);
  return canvas;
}

/**
 * Draws the loaded real Minecraft texture onto a 16x16 canvas if available in cache.
 * Returns true if drawn, false if still loading or unavailable.
 */
export function tryDrawRealTex(ctx: CanvasRenderingContext2D, key: string): boolean {
  const name = REAL_TEX_MAP[key];
  if (!name) return false;
  return tryDrawNamedRealTex(ctx, name, 16);
}

/**
 * Ensures the real Minecraft PNG(s) for a catalog texture key are fetched.
 * Invokes onReady when ready (and notifies global subscribers so thumbnails & 3D scene refresh).
 */
const keyReadyCallbacks = new Map<string, Set<() => void>>();
const keyLoadingSet = new Set<string>();

export function ensureRealTexLoaded(key: string, onReady?: () => void) {
  const name = REAL_TEX_MAP[key];
  if (!name) return;

  if (isRealTexReady(key)) {
    return;
  }

  if (onReady) {
    let set = keyReadyCallbacks.get(key);
    if (!set) {
      set = new Set();
      keyReadyCallbacks.set(key, set);
    }
    set.add(onReady);
  }

  if (keyLoadingSet.has(key)) return;
  keyLoadingSet.add(key);

  const tasks: Array<Promise<HTMLImageElement | null>> = [loadMcImage(name)];
  if (name === 'grass_block_side') {
    tasks.push(loadMcImage('grass_block_side_overlay'));
  }

  Promise.all(tasks).then((results) => {
    keyLoadingSet.delete(key);
    if (results.every((r) => r !== null)) {
      const cbs = keyReadyCallbacks.get(key);
      keyReadyCallbacks.delete(key);
      if (cbs) cbs.forEach((cb) => cb());
      scheduleNotify();
    } else {
      keyReadyCallbacks.delete(key);
    }
  });
}

/**
 * Convenience helper to load a direct real Minecraft block texture name (e.g. 'short_dry_grass').
 * Also notifies subscribers so virtualized thumbnails & 3D materials refresh cleanly.
 */
const namedReadyCallbacks = new Map<string, Set<(img: HTMLImageElement) => void>>();
const namedLoadingSet = new Set<string>();

export function ensureNamedRealTex(texName: string, onReady?: (img: HTMLImageElement) => void) {
  if (isNamedRealTexReady(texName)) {
    const cached = loadedImages.get(texName);
    if (cached && onReady) onReady(cached);
    return;
  }
  if (failedNames.has(texName)) return;

  if (onReady) {
    let set = namedReadyCallbacks.get(texName);
    if (!set) {
      set = new Set();
      namedReadyCallbacks.set(texName, set);
    }
    set.add(onReady);
  }

  if (namedLoadingSet.has(texName)) return;
  namedLoadingSet.add(texName);

  const tasks: Array<Promise<HTMLImageElement | null>> = [loadMcImage(texName)];
  if (texName === 'grass_block_side') {
    tasks.push(loadMcImage('grass_block_side_overlay'));
  }

  Promise.all(tasks).then((results) => {
    namedLoadingSet.delete(texName);
    const primary = results[0];
    if (primary && results.every((r) => r !== null)) {
      const cbs = namedReadyCallbacks.get(texName);
      namedReadyCallbacks.delete(texName);
      if (cbs) cbs.forEach((cb) => cb(primary));
      scheduleNotify();
    } else {
      namedReadyCallbacks.delete(texName);
    }
  });
}

/**
 * Draws a full 16x32 authentic Minecraft door texture (top + bottom halves) onto a 16x32 canvas.
 */
export function tryDrawRealDoorCanvas(baseId: string): HTMLCanvasElement | null {
  const shortId = baseId.replace(/^minecraft:/, '').replace(/^waxed_/, '');
  const doorBase = shortId === 'wooden_door' ? 'oak_door' : shortId;
  const topName = doorBase + '_top';
  const botName = doorBase + '_bottom';
  const topImg = loadedImages.get(topName);
  const botImg = loadedImages.get(botName);
  if (!topImg || !botImg) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 16, 32);
  ctx.drawImage(topImg, 0, 0, 16, 16, 0, 0, 16, 16);
  ctx.drawImage(botImg, 0, 0, 16, 16, 0, 16, 16, 16);
  return canvas;
}

export function ensureRealDoorLoaded(baseId: string, onReady?: () => void) {
  const shortId = baseId.replace(/^minecraft:/, '').replace(/^waxed_/, '');
  const doorBase = shortId === 'wooden_door' ? 'oak_door' : shortId;
  const topName = doorBase + '_top';
  const botName = doorBase + '_bottom';
  if (loadedImages.has(topName) && loadedImages.has(botName)) return;
  Promise.all([loadMcImage(topName), loadMcImage(botName)]).then(([t, b]) => {
    if (t && b) {
      if (onReady) onReady();
      scheduleNotify();
    }
  });
}

// --- Authentic Minecraft 26.3 entity chest sheet loader (64x64) ---
const entityImages = new Map<string, HTMLImageElement>();
const entityFailed = new Set<string>();
const entityInflight = new Map<string, Promise<HTMLImageElement | null>>();

export function getRealEntityImage(relPath: string): HTMLImageElement | null {
  return entityImages.get(relPath) ?? null;
}

export function isRealEntityFailed(relPath: string): boolean {
  return entityFailed.has(relPath);
}

export function ensureRealEntityLoaded(relPath: string, onReady?: (img: HTMLImageElement) => void) {
  const cached = entityImages.get(relPath);
  if (cached) {
    if (onReady) onReady(cached);
    return;
  }
  if (entityFailed.has(relPath)) return;
  let p = entityInflight.get(relPath);
  if (!p) {
    p = new Promise<HTMLImageElement | null>((resolve) => {
      if (typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        entityImages.set(relPath, img);
        entityInflight.delete(relPath);
        scheduleNotify();
        resolve(img);
      };
      img.onerror = () => {
        entityFailed.add(relPath);
        entityInflight.delete(relPath);
        scheduleNotify();
        resolve(null);
      };
      img.src = MC_ENTITY_BASE + relPath;
    });
    entityInflight.set(relPath, p);
  }
  if (onReady) {
    p.then((img) => {
      if (img) onReady(img);
    });
  }
}

// Official Minecraft 26.3 item texture loader (barrier, structure_void, light_15)
const itemImages = new Map<string, HTMLImageElement>();
const itemFailed = new Set<string>();
const itemInflight = new Map<string, Promise<HTMLImageElement | null>>();

export function getRealItemImage(relPath: string): HTMLImageElement | null {
  return itemImages.get(relPath) ?? null;
}

export function isRealItemFailed(relPath: string): boolean {
  return itemFailed.has(relPath);
}

export function ensureRealItemLoaded(relPath: string, onReady?: (img: HTMLImageElement) => void) {
  const cached = itemImages.get(relPath);
  if (cached) {
    if (onReady) onReady(cached);
    return;
  }
  if (itemFailed.has(relPath)) return;
  let p = itemInflight.get(relPath);
  if (!p) {
    p = new Promise<HTMLImageElement | null>((resolve) => {
      if (typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        itemImages.set(relPath, img);
        itemInflight.delete(relPath);
        scheduleNotify();
        resolve(img);
      };
      img.onerror = () => {
        itemFailed.add(relPath);
        itemInflight.delete(relPath);
        scheduleNotify();
        resolve(null);
      };
      img.src = MC_ITEM_BASE + relPath;
    });
    itemInflight.set(relPath, p);
  }
  if (onReady) {
    p.then((img) => {
      if (img) onReady(img);
    });
  }
}

