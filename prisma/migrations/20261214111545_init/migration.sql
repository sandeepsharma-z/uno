-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `display_name` VARCHAR(24) NOT NULL,
    `email_normalized` VARCHAR(191) NULL,
    `password_hash` VARCHAR(255) NULL,
    `avatar_key` VARCHAR(100) NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'DELETED') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `last_seen_at` DATETIME(3) NULL,

    UNIQUE INDEX `users_email_normalized_key`(`email_normalized`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `token_hash` CHAR(64) NOT NULL,
    `csrf_secret_hash` CHAR(64) NOT NULL,
    `device_label` VARCHAR(100) NULL,
    `ip_hash` CHAR(64) NULL,
    `user_agent_hash` CHAR(64) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `sessions_token_hash_key`(`token_hash`),
    INDEX `sessions_user_id_idx`(`user_id`),
    INDEX `sessions_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rooms` (
    `id` CHAR(36) NOT NULL,
    `code` CHAR(6) NOT NULL,
    `name` VARCHAR(32) NOT NULL,
    `status` ENUM('WAITING', 'PLAYING', 'FINISHED', 'ABANDONED') NOT NULL DEFAULT 'WAITING',
    `visibility` ENUM('PRIVATE', 'PUBLIC') NOT NULL DEFAULT 'PRIVATE',
    `host_room_player_id` CHAR(36) NULL,
    `max_players` TINYINT UNSIGNED NOT NULL DEFAULT 4,
    `starting_hand_size` TINYINT UNSIGNED NOT NULL DEFAULT 7,
    `game_mode` ENUM('QUICK', 'CHAMPIONSHIP') NOT NULL DEFAULT 'QUICK',
    `score_target` SMALLINT UNSIGNED NULL DEFAULT 500,
    `turn_timeout_seconds` TINYINT UNSIGNED NULL,
    `rules_json` JSON NOT NULL,
    `settings_version` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `rooms_code_key`(`code`),
    INDEX `rooms_status_expires_at_idx`(`status`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `room_players` (
    `id` CHAR(36) NOT NULL,
    `room_id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `display_name` VARCHAR(24) NOT NULL,
    `normalized_name` VARCHAR(24) NOT NULL,
    `seat_index` TINYINT UNSIGNED NOT NULL,
    `role` ENUM('PLAYER', 'SPECTATOR') NOT NULL DEFAULT 'PLAYER',
    `status` ENUM('JOINED', 'READY', 'PLAYING', 'DISCONNECTED', 'LEFT', 'KICKED') NOT NULL DEFAULT 'JOINED',
    `is_host` BOOLEAN NOT NULL DEFAULT false,
    `score` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `connection_version` INTEGER UNSIGNED NOT NULL DEFAULT 1,
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `disconnected_at` DATETIME(3) NULL,
    `left_at` DATETIME(3) NULL,

    INDEX `room_players_room_id_normalized_name_status_idx`(`room_id`, `normalized_name`, `status`),
    INDEX `room_players_session_id_idx`(`session_id`),
    INDEX `room_players_user_id_idx`(`user_id`),
    UNIQUE INDEX `room_players_room_id_seat_index_key`(`room_id`, `seat_index`),
    UNIQUE INDEX `room_players_room_id_session_id_key`(`room_id`, `session_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matches` (
    `id` CHAR(36) NOT NULL,
    `room_id` CHAR(36) NOT NULL,
    `status` ENUM('ACTIVE', 'FINISHED', 'ABANDONED') NOT NULL DEFAULT 'ACTIVE',
    `mode` ENUM('QUICK', 'CHAMPIONSHIP') NOT NULL,
    `rules_snapshot_json` JSON NOT NULL,
    `current_round_number` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `winner_room_player_id` CHAR(36) NULL,
    `state_version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finished_at` DATETIME(3) NULL,

    INDEX `matches_room_id_status_idx`(`room_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rounds` (
    `id` CHAR(36) NOT NULL,
    `match_id` CHAR(36) NOT NULL,
    `round_number` SMALLINT UNSIGNED NOT NULL,
    `status` ENUM('ACTIVE', 'FINISHED') NOT NULL DEFAULT 'ACTIVE',
    `dealer_room_player_id` CHAR(36) NOT NULL,
    `current_room_player_id` CHAR(36) NOT NULL,
    `direction` TINYINT NOT NULL DEFAULT 1,
    `active_color` ENUM('RED', 'YELLOW', 'GREEN', 'BLUE') NULL,
    `top_card_instance_id` CHAR(36) NULL,
    `phase` ENUM('AWAITING_PLAY', 'AWAITING_OPENING_COLOR', 'AWAITING_WILD_FOUR_RESPONSE', 'FINISHED') NOT NULL DEFAULT 'AWAITING_PLAY',
    `pending_action_json` JSON NULL,
    `turn_started_at` DATETIME(3) NULL,
    `turn_deadline_at` DATETIME(3) NULL,
    `winner_room_player_id` CHAR(36) NULL,
    `state_version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `snapshot_json` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finished_at` DATETIME(3) NULL,

    INDEX `rounds_match_id_status_idx`(`match_id`, `status`),
    INDEX `rounds_turn_deadline_at_idx`(`turn_deadline_at`),
    UNIQUE INDEX `rounds_match_id_round_number_key`(`match_id`, `round_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `round_cards` (
    `id` CHAR(36) NOT NULL,
    `round_id` CHAR(36) NOT NULL,
    `deck_key` VARCHAR(40) NOT NULL,
    `color` ENUM('RED', 'YELLOW', 'GREEN', 'BLUE') NULL,
    `kind` ENUM('NUMBER', 'SKIP', 'REVERSE', 'DRAW_TWO', 'WILD', 'WILD_DRAW_FOUR') NOT NULL,
    `number_value` TINYINT UNSIGNED NULL,
    `zone` ENUM('DRAW', 'HAND', 'DISCARD') NOT NULL,
    `owner_room_player_id` CHAR(36) NULL,
    `position_index` SMALLINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `round_cards_round_id_zone_position_index_idx`(`round_id`, `zone`, `position_index`),
    INDEX `round_cards_round_id_owner_room_player_id_zone_idx`(`round_id`, `owner_room_player_id`, `zone`),
    UNIQUE INDEX `round_cards_round_id_deck_key_key`(`round_id`, `deck_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `turn_actions` (
    `id` CHAR(36) NOT NULL,
    `match_id` CHAR(36) NOT NULL,
    `round_id` CHAR(36) NOT NULL,
    `room_player_id` CHAR(36) NOT NULL,
    `idempotency_key` CHAR(36) NOT NULL,
    `action_type` VARCHAR(40) NOT NULL,
    `request_payload_json` JSON NOT NULL,
    `result_status` ENUM('ACCEPTED', 'REJECTED') NOT NULL,
    `result_code` VARCHAR(50) NOT NULL,
    `state_version_before` BIGINT UNSIGNED NOT NULL,
    `state_version_after` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `turn_actions_match_id_created_at_idx`(`match_id`, `created_at`),
    INDEX `turn_actions_round_id_idx`(`round_id`),
    UNIQUE INDEX `turn_actions_room_player_id_idempotency_key_key`(`room_player_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `game_events` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `room_id` CHAR(36) NOT NULL,
    `match_id` CHAR(36) NULL,
    `round_id` CHAR(36) NULL,
    `state_version` BIGINT UNSIGNED NOT NULL,
    `event_type` VARCHAR(50) NOT NULL,
    `public_payload_json` JSON NOT NULL,
    `actor_room_player_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `game_events_room_id_id_idx`(`room_id`, `id`),
    INDEX `game_events_match_id_id_idx`(`match_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `round_scores` (
    `id` CHAR(36) NOT NULL,
    `round_id` CHAR(36) NOT NULL,
    `room_player_id` CHAR(36) NOT NULL,
    `cards_remaining` SMALLINT UNSIGNED NOT NULL,
    `hand_points` SMALLINT UNSIGNED NOT NULL,
    `round_points_awarded` SMALLINT UNSIGNED NOT NULL,
    `total_score_after` INTEGER UNSIGNED NOT NULL,

    UNIQUE INDEX `round_scores_round_id_room_player_id_key`(`round_id`, `room_player_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_players` ADD CONSTRAINT `room_players_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_players` ADD CONSTRAINT `room_players_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_players` ADD CONSTRAINT `room_players_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matches` ADD CONSTRAINT `matches_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rounds` ADD CONSTRAINT `rounds_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `round_cards` ADD CONSTRAINT `round_cards_round_id_fkey` FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `turn_actions` ADD CONSTRAINT `turn_actions_match_id_fkey` FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `turn_actions` ADD CONSTRAINT `turn_actions_round_id_fkey` FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `game_events` ADD CONSTRAINT `game_events_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `round_scores` ADD CONSTRAINT `round_scores_round_id_fkey` FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
