-- Premier League Betting Database Schema
-- Compatible with Supabase PostgreSQL

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users table
CREATE TABLE users (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(20) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    date_of_birth DATE,
    nationality VARCHAR(100),
    is_verified BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    balance DECIMAL(12, 2) DEFAULT 0.00,
    bonus_balance DECIMAL(12, 2) DEFAULT 0.00,
    total_deposits DECIMAL(12, 2) DEFAULT 0.00,
    total_withdrawals DECIMAL(12, 2) DEFAULT 0.00,
    total_bets DECIMAL(12, 2) DEFAULT 0.00,
    total_winnings DECIMAL(12, 2) DEFAULT 0.00,
    referral_code VARCHAR(10) UNIQUE,
    referred_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE
);

-- Teams table
CREATE TABLE teams (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    short_name VARCHAR(10) UNIQUE NOT NULL,
    logo_url TEXT,
    stadium VARCHAR(100),
    founded_year INTEGER,
    league VARCHAR(100) DEFAULT 'Premier League',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Players table
CREATE TABLE players (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    full_name VARCHAR(200) GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED,
    position VARCHAR(50),
    nationality VARCHAR(100),
    date_of_birth DATE,
    height INTEGER,
    weight INTEGER,
    team_id UUID REFERENCES teams(id),
    jersey_number INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    market_value DECIMAL(12, 2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Matches table
CREATE TABLE matches (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    home_team_id UUID REFERENCES teams(id),
    away_team_id UUID REFERENCES teams(id),
    match_date TIMESTAMP WITH TIME ZONE NOT NULL,
    venue VARCHAR(100),
    round VARCHAR(50),
    season VARCHAR(20) DEFAULT '2024/25',
    status VARCHAR(20) DEFAULT 'scheduled', -- scheduled, live, finished, postponed
    home_score INTEGER DEFAULT 0,
    away_score INTEGER DEFAULT 0,
    home_halftime_score INTEGER,
    away_halftime_score INTEGER,
    minute INTEGER DEFAULT 0,
    extra_time INTEGER DEFAULT 0,
    referee VARCHAR(100),
    attendance INTEGER,
    weather VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Odds table
CREATE TABLE odds (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    match_id UUID REFERENCES matches(id),
    home_win_odds DECIMAL(5, 2) NOT NULL,
    draw_odds DECIMAL(5, 2) NOT NULL,
    away_win_odds DECIMAL(5, 2) NOT NULL,
    over_2_5_odds DECIMAL(5, 2),
    under_2_5_odds DECIMAL(5, 2),
    both_teams_to_score_odds DECIMAL(5, 2),
    correct_score_odds JSONB,
    first_goalscorer_odds JSONB,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bets table
CREATE TABLE bets (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id) NOT NULL,
    match_id UUID REFERENCES matches(id),
    bet_type VARCHAR(50) NOT NULL, -- match_winner, over_under, correct_score, first_goalscorer
    selection VARCHAR(100) NOT NULL, -- home, draw, away, over_2_5, under_2_5, etc.
    odds DECIMAL(5, 2) NOT NULL,
    stake DECIMAL(10, 2) NOT NULL,
    potential_win DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending', -- pending, won, lost, void, cashed_out
    cash_out_amount DECIMAL(10, 2),
    cash_out_time TIMESTAMP WITH TIME ZONE,
    settled_time TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bet Slips table (for multiple bets)
CREATE TABLE bet_slips (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id) NOT NULL,
    slip_type VARCHAR(20) DEFAULT 'single', -- single, multiple, system
    total_stake DECIMAL(10, 2) NOT NULL,
    total_odds DECIMAL(8, 2) NOT NULL,
    potential_win DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    cash_out_amount DECIMAL(10, 2),
    cash_out_time TIMESTAMP WITH TIME ZONE,
    settled_time TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bet Slip Items table
CREATE TABLE bet_slip_items (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    bet_slip_id UUID REFERENCES bet_slips(id) ON DELETE CASCADE,
    bet_id UUID REFERENCES bets(id),
    match_id UUID REFERENCES matches(id),
    bet_type VARCHAR(50) NOT NULL,
    selection VARCHAR(100) NOT NULL,
    odds DECIMAL(5, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Transactions table
CREATE TABLE transactions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id) NOT NULL,
    transaction_type VARCHAR(20) NOT NULL, -- deposit, withdrawal, bet, win, bonus, cash_out
    amount DECIMAL(10, 2) NOT NULL,
    balance_before DECIMAL(12, 2) NOT NULL,
    balance_after DECIMAL(12, 2) NOT NULL,
    reference_id UUID, -- Reference to bet_id, bonus_id, etc.
    payment_method VARCHAR(50), -- mpesa, card, bank_transfer
    payment_reference VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending', -- pending, completed, failed, cancelled
    description TEXT,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- M-Pesa Transactions table
CREATE TABLE mpesa_transactions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id),
    transaction_id VARCHAR(100) UNIQUE NOT NULL,
    transaction_type VARCHAR(50) NOT NULL, -- CustomerPayBillOnline, CustomerTransferFundsToBusiness
    amount DECIMAL(10, 2) NOT NULL,
    phone_number VARCHAR(20) NOT NULL,
    business_shortcode VARCHAR(10) NOT NULL,
    account_reference VARCHAR(100),
    transaction_desc VARCHAR(100),
    status VARCHAR(20) DEFAULT 'pending', -- pending, completed, failed
    response_data JSONB,
    callback_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bonuses table
CREATE TABLE bonuses (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    bonus_type VARCHAR(50) NOT NULL, -- welcome, deposit, loyalty, referral, weekend
    bonus_amount DECIMAL(10, 2),
    bonus_percentage DECIMAL(5, 2),
    min_deposit DECIMAL(10, 2),
    max_bonus DECIMAL(10, 2),
    wagering_requirements INTEGER DEFAULT 1, -- multiplier
    validity_days INTEGER DEFAULT 30,
    is_active BOOLEAN DEFAULT TRUE,
    start_date TIMESTAMP WITH TIME ZONE,
    end_date TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- User Bonuses table
CREATE TABLE user_bonuses (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id) NOT NULL,
    bonus_id UUID REFERENCES bonuses(id) NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    wagering_requirements INTEGER DEFAULT 1,
    amount_wagered DECIMAL(10, 2) DEFAULT 0.00,
    amount_won DECIMAL(10, 2) DEFAULT 0.00,
    status VARCHAR(20) DEFAULT 'active', -- active, completed, expired, cancelled
    awarded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- League Table
CREATE TABLE league_table (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    season VARCHAR(20) DEFAULT '2024/25',
    team_id UUID REFERENCES teams(id),
    played INTEGER DEFAULT 0,
    won INTEGER DEFAULT 0,
    drawn INTEGER DEFAULT 0,
    lost INTEGER DEFAULT 0,
    goals_for INTEGER DEFAULT 0,
    goals_against INTEGER DEFAULT 0,
    goal_difference INTEGER DEFAULT 0,
    points INTEGER DEFAULT 0,
    form VARCHAR(10) DEFAULT '', -- Last 5 matches: WWWLD
    position INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Player Statistics
CREATE TABLE player_statistics (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    player_id UUID REFERENCES players(id),
    season VARCHAR(20) DEFAULT '2024/25',
    team_id UUID REFERENCES teams(id),
    appearances INTEGER DEFAULT 0,
    goals INTEGER DEFAULT 0,
    assists INTEGER DEFAULT 0,
    yellow_cards INTEGER DEFAULT 0,
    red_cards INTEGER DEFAULT 0,
    minutes_played INTEGER DEFAULT 0,
    clean_sheets INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- User Sessions table
CREATE TABLE user_sessions (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id) NOT NULL,
    session_token VARCHAR(255) UNIQUE NOT NULL,
    ip_address INET,
    user_agent TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- System Settings table
CREATE TABLE system_settings (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    setting_key VARCHAR(100) UNIQUE NOT NULL,
    setting_value TEXT,
    setting_type VARCHAR(20) DEFAULT 'string', -- string, number, boolean, json
    description TEXT,
    is_public BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Audit Log table
CREATE TABLE audit_log (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    table_name VARCHAR(100),
    record_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better performance
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_phone ON users(phone);
CREATE INDEX idx_users_referral_code ON users(referral_code);
CREATE INDEX idx_users_referred_by ON users(referred_by);

CREATE INDEX idx_matches_date ON matches(match_date);
CREATE INDEX idx_matches_status ON matches(status);
CREATE INDEX idx_matches_teams ON matches(home_team_id, away_team_id);

CREATE INDEX idx_odds_match_id ON odds(match_id);
CREATE INDEX idx_odds_active ON odds(is_active);

CREATE INDEX idx_bets_user_id ON bets(user_id);
CREATE INDEX idx_bets_match_id ON bets(match_id);
CREATE INDEX idx_bets_status ON bets(status);
CREATE INDEX idx_bets_created_at ON bets(created_at);

CREATE INDEX idx_bet_slips_user_id ON bet_slips(user_id);
CREATE INDEX idx_bet_slips_status ON bet_slips(status);

CREATE INDEX idx_transactions_user_id ON transactions(user_id);
CREATE INDEX idx_transactions_type ON transactions(transaction_type);
CREATE INDEX idx_transactions_status ON transactions(status);
CREATE INDEX idx_transactions_created_at ON transactions(created_at);

CREATE INDEX idx_mpesa_transactions_user_id ON mpesa_transactions(user_id);
CREATE INDEX idx_mpesa_transactions_transaction_id ON mpesa_transactions(transaction_id);
CREATE INDEX idx_mpesa_transactions_status ON mpesa_transactions(status);

CREATE INDEX idx_user_bonuses_user_id ON user_bonuses(user_id);
CREATE INDEX idx_user_bonuses_status ON user_bonuses(status);
CREATE INDEX idx_user_bonuses_expires_at ON user_bonuses(expires_at);

CREATE INDEX idx_league_table_season ON league_table(season);
CREATE INDEX idx_league_table_points ON league_table(points DESC);
CREATE INDEX idx_league_table_position ON league_table(position);

CREATE INDEX idx_player_statistics_player_id ON player_statistics(player_id);
CREATE INDEX idx_player_statistics_season ON player_statistics(season);

CREATE INDEX idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX idx_user_sessions_expires_at ON user_sessions(expires_at);

CREATE INDEX idx_audit_log_user_id ON audit_log(user_id);
CREATE INDEX idx_audit_log_action ON audit_log(action);
CREATE INDEX idx_audit_log_created_at ON audit_log(created_at);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_teams_updated_at BEFORE UPDATE ON teams
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_players_updated_at BEFORE UPDATE ON players
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_matches_updated_at BEFORE UPDATE ON matches
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_odds_updated_at BEFORE UPDATE ON odds
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bets_updated_at BEFORE UPDATE ON bets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bet_slips_updated_at BEFORE UPDATE ON bet_slips
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_mpesa_transactions_updated_at BEFORE UPDATE ON mpesa_transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bonuses_updated_at BEFORE UPDATE ON bonuses
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_bonuses_updated_at BEFORE UPDATE ON user_bonuses
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_league_table_updated_at BEFORE UPDATE ON league_table
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_player_statistics_updated_at BEFORE UPDATE ON player_statistics
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_sessions_updated_at BEFORE UPDATE ON user_sessions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_system_settings_updated_at BEFORE UPDATE ON system_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Row Level Security (RLS) policies
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE bets ENABLE ROW LEVEL SECURITY;
ALTER TABLE bet_slips ENABLE ROW LEVEL SECURITY;
ALTER TABLE bet_slip_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mpesa_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_bonuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;

-- Users can only see their own data
CREATE POLICY "Users can view own data" ON users
    FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update own data" ON users
    FOR UPDATE USING (auth.uid() = id);

-- Bets policies
CREATE POLICY "Users can view own bets" ON bets
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own bets" ON bets
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Bet slips policies
CREATE POLICY "Users can view own bet slips" ON bet_slips
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own bet slips" ON bet_slips
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Transactions policies
CREATE POLICY "Users can view own transactions" ON transactions
    FOR SELECT USING (auth.uid() = user_id);

-- M-Pesa transactions policies
CREATE POLICY "Users can view own mpesa transactions" ON mpesa_transactions
    FOR SELECT USING (auth.uid() = user_id);

-- User bonuses policies
CREATE POLICY "Users can view own bonuses" ON user_bonuses
    FOR SELECT USING (auth.uid() = user_id);

-- User sessions policies
CREATE POLICY "Users can view own sessions" ON user_sessions
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own sessions" ON user_sessions
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Insert initial data
INSERT INTO teams (name, short_name, stadium, founded_year) VALUES
('Manchester City', 'MCI', 'Etihad Stadium', 1880),
('Manchester United', 'MUN', 'Old Trafford', 1878),
('Liverpool', 'LIV', 'Anfield', 1892),
('Chelsea', 'CHE', 'Stamford Bridge', 1905),
('Arsenal', 'ARS', 'Emirates Stadium', 1886),
('Tottenham Hotspur', 'TOT', 'Tottenham Hotspur Stadium', 1882),
('Newcastle United', 'NEW', 'St James'' Park', 1892),
('Aston Villa', 'AVL', 'Villa Park', 1874),
('West Ham United', 'WHU', 'London Stadium', 1895),
('Crystal Palace', 'CRY', 'Selhurst Park', 1905),
('Leicester City', 'LEI', 'King Power Stadium', 1884),
('Everton', 'EVE', 'Goodison Park', 1878),
('Brentford', 'BRE', 'Gtech Community Stadium', 1889),
('Fulham', 'FUL', 'Craven Cottage', 1879),
('Nottingham Forest', 'NOT', 'City Ground', 1865),
('Bournemouth', 'BOU', 'Vitality Stadium', 1899),
('Wolverhampton', 'WOL', 'Molineux Stadium', 1877),
('Brighton & Hove Albion', 'BHA', 'Falmer Stadium', 1901),
('Burnley', 'BUR', 'Turf Moor', 1884),
('Luton Town', 'LUT', 'Kenilworth Road', 1885),
('Sheffield United', 'SHU', 'Bramall Lane', 1855);

-- Insert initial bonuses
INSERT INTO bonuses (name, description, bonus_type, bonus_amount, bonus_percentage, min_deposit, max_bonus, wagering_requirements, validity_days, is_active) VALUES
('Welcome Bonus', 'First deposit bonus for new users', 'welcome', NULL, 100.00, 100.00, 1000.00, 10, 30, TRUE),
('Weekend Special', 'Double odds on selected weekend matches', 'weekend', NULL, NULL, NULL, NULL, 5, 3, TRUE),
('Loyalty Bonus', 'Bonus for loyal customers after 10 deposits', 'loyalty', 200.00, NULL, NULL, NULL, 8, 60, TRUE),
('Referral Bonus', 'Bonus for referring friends', 'referral', 100.00, NULL, NULL, NULL, 5, 30, TRUE),
('Second Deposit Bonus', '50% bonus on second deposit', 'deposit', NULL, 50.00, 100.00, 500.00, 8, 30, TRUE);

-- Insert system settings
INSERT INTO system_settings (setting_key, setting_value, setting_type, description, is_public) VALUES
('min_bet_amount', '100', 'number', 'Minimum bet amount in KSH', TRUE),
('min_deposit_amount', '50', 'number', 'Minimum deposit amount in KSH', TRUE),
('min_withdrawal_amount', '50', 'number', 'Minimum withdrawal amount in KSH', TRUE),
('max_bet_amount', '100000', 'number', 'Maximum bet amount in KSH', TRUE),
('cash_out_percentage', '70', 'number', 'Cash out return percentage', TRUE),
('odds_update_interval', '3', 'number', 'Odds update interval in seconds', FALSE),
('live_odds_enabled', 'true', 'boolean', 'Enable live odds updates', TRUE),
('maintenance_mode', 'false', 'boolean', 'Site maintenance mode', TRUE),
('site_version', '1.0.0', 'string', 'Current site version', TRUE);

-- Create views for common queries
CREATE VIEW user_summary AS
SELECT 
    u.id,
    u.username,
    u.email,
    u.balance,
    u.bonus_balance,
    u.total_deposits,
    u.total_withdrawals,
    u.total_bets,
    u.total_winnings,
    COUNT(b.id) as total_bet_count,
    COUNT(CASE WHEN b.status = 'won' THEN 1 END) as winning_bets,
    ROUND(
        CASE 
            WHEN COUNT(b.id) > 0 THEN 
                (COUNT(CASE WHEN b.status = 'won' THEN 1 END) * 100.0 / COUNT(b.id))
            ELSE 0 
        END, 2
    ) as win_rate,
    u.created_at,
    u.last_login
FROM users u
LEFT JOIN bets b ON u.id = b.user_id
GROUP BY u.id, u.username, u.email, u.balance, u.bonus_balance, 
         u.total_deposits, u.total_withdrawals, u.total_bets, 
         u.total_winnings, u.created_at, u.last_login;

CREATE VIEW active_bets AS
SELECT 
    b.*,
    m.home_team_id,
    m.away_team_id,
    m.match_date,
    m.status as match_status,
    ht.name as home_team_name,
    at.name as away_team_name
FROM bets b
JOIN matches m ON b.match_id = m.id
JOIN teams ht ON m.home_team_id = ht.id
JOIN teams at ON m.away_team_id = at.id
WHERE b.status = 'pending' AND m.status IN ('scheduled', 'live');

CREATE VIEW recent_transactions AS
SELECT 
    t.*,
    u.username
FROM transactions t
JOIN users u ON t.user_id = u.id
ORDER BY t.created_at DESC
LIMIT 100;
