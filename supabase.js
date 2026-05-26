// Supabase Database Integration
// Premier League Betting Platform

import { createClient } from '@supabase/supabase-js';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Check if Supabase is configured
const isSupabaseConfigured = supabaseUrl && supabaseAnonKey && supabaseServiceKey && 
                           supabaseUrl !== 'https://your-project-id.supabase.co' &&
                           supabaseAnonKey !== 'your_supabase_anon_key_here' &&
                           supabaseServiceKey !== 'your_supabase_service_role_key_here';

// Public client (for client-side operations)
export const supabase = isSupabaseConfigured ? createClient(supabaseUrl, supabaseAnonKey) : null;

// Admin client (for server-side operations)
export const supabaseAdmin = isSupabaseConfigured ? createClient(supabaseUrl, supabaseServiceKey) : null;

// Database helper functions
export const db = {
  // Helper function to check if Supabase is available
  _checkSupabase() {
    if (!supabase || !supabaseAdmin) {
      throw new Error('Supabase is not configured. Please set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in your .env file.');
    }
  },

  // User operations
  async createUser(userData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('users')
      .insert([userData])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getUserById(userId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single();
    
    if (error) throw error;
    return data;
  },

  async getUserByEmail(email) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .single();
    
    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  async updateUser(userId, updateData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateUserBalance(userId, newBalance) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('users')
      .update({ 
        balance: newBalance,
        updated_at: new Date().toISOString()
      })
      .eq('id', userId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Team operations
  async getTeams() {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('teams')
      .select('*')
      .eq('is_active', true)
      .order('name');
    
    if (error) throw error;
    return data;
  },

  async getTeamById(teamId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('teams')
      .select('*')
      .eq('id', teamId)
      .single();
    
    if (error) throw error;
    return data;
  },

  // Match operations
  async getMatches(filters = {}) {
    this._checkSupabase();
    let query = supabase
      .from('matches')
      .select(`
        *,
        home_team:teams!matches_home_team_id_fkey(name, short_name, logo_url),
        away_team:teams!matches_away_team_id_fkey(name, short_name, logo_url),
        odds:odds(*)
      `);

    if (filters.status) {
      query = query.eq('status', filters.status);
    }
    
    if (filters.season) {
      query = query.eq('season', filters.season);
    }

    if (filters.date_from) {
      query = query.gte('match_date', filters.date_from);
    }

    if (filters.date_to) {
      query = query.lte('match_date', filters.date_to);
    }

    const { data, error } = await query.order('match_date', { ascending: true });
    
    if (error) throw error;
    return data;
  },

  async getMatchById(matchId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('matches')
      .select(`
        *,
        home_team:teams!matches_home_team_id_fkey(name, short_name, logo_url),
        away_team:teams!matches_away_team_id_fkey(name, short_name, logo_url),
        odds:odds(*)
      `)
      .eq('id', matchId)
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateMatch(matchId, updateData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('matches')
      .update(updateData)
      .eq('id', matchId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Odds operations
  async getOddsByMatchId(matchId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('odds')
      .select('*')
      .eq('match_id', matchId)
      .eq('is_active', true)
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateOdds(matchId, oddsData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('odds')
      .update({
        ...oddsData,
        updated_at: new Date().toISOString()
      })
      .eq('match_id', matchId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Bet operations
  async createBet(betData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bets')
      .insert([betData])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getUserBets(userId, filters = {}) {
    this._checkSupabase();
    let query = supabase
      .from('bets')
      .select(`
        *,
        match:matches(
          home_team:teams!matches_home_team_id_fkey(name, short_name),
          away_team:teams!matches_away_team_id_fkey(name, short_name)
        )
      `)
      .eq('user_id', userId);

    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    if (filters.limit) {
      query = query.limit(filters.limit);
    }

    const { data, error } = await query.order('created_at', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async updateBet(betId, updateData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bets')
      .update(updateData)
      .eq('id', betId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async cashOutBet(betId, cashOutAmount) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bets')
      .update({
        status: 'cashed_out',
        cash_out_amount: cashOutAmount,
        cash_out_time: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', betId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Bet Slip operations
  async createBetSlip(slipData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bet_slips')
      .insert([slipData])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async addBetSlipItems(slipId, items) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bet_slip_items')
      .insert(items.map(item => ({ ...item, bet_slip_id: slipId })))
      .select();
    
    if (error) throw error;
    return data;
  },

  async getUserBetSlips(userId, filters = {}) {
    this._checkSupabase();
    let query = supabase
      .from('bet_slips')
      .select(`
        *,
        bet_slip_items:bet_slip_items(
          *,
          match:matches(
            home_team:teams!matches_home_team_id_fkey(name, short_name),
            away_team:teams!matches_away_team_id_fkey(name, short_name)
          )
        )
      `)
      .eq('user_id', userId);

    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    if (filters.limit) {
      query = query.limit(filters.limit);
    }

    const { data, error } = await query.order('created_at', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  // Transaction operations
  async createTransaction(transactionData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('transactions')
      .insert([transactionData])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getUserTransactions(userId, filters = {}) {
    this._checkSupabase();
    let query = supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userId);

    if (filters.type) {
      query = query.eq('transaction_type', filters.type);
    }

    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    if (filters.limit) {
      query = query.limit(filters.limit);
    }

    const { data, error } = await query.order('created_at', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  // M-Pesa operations
  async createMpesaTransaction(mpesaData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('mpesa_transactions')
      .insert([mpesaData])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateMpesaTransaction(transactionId, updateData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('mpesa_transactions')
      .update(updateData)
      .eq('transaction_id', transactionId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async getMpesaTransactionByTransactionId(transactionId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('mpesa_transactions')
      .select('*')
      .eq('transaction_id', transactionId)
      .single();
    
    if (error) throw error;
    return data;
  },

  // Bonus operations
  async getActiveBonuses() {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('bonuses')
      .select('*')
      .eq('is_active', true)
      .or(`start_date.is.null,start_date.lte.${new Date().toISOString()}`)
      .or(`end_date.is.null,end_date.gte.${new Date().toISOString()}`)
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async getUserBonuses(userId, filters = {}) {
    this._checkSupabase();
    let query = supabase
      .from('user_bonuses')
      .select(`
        *,
        bonus:bonuses(*)
      `)
      .eq('user_id', userId);

    if (filters.status) {
      query = query.eq('status', filters.status);
    }

    if (filters.active_only) {
      query = query.eq('status', 'active').gt('expires_at', new Date().toISOString());
    }

    const { data, error } = await query.order('awarded_at', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async awardUserBonus(userId, bonusId, amount) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_bonuses')
      .insert([{
        user_id: userId,
        bonus_id: bonusId,
        amount: amount,
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
        status: 'active'
      }])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async updateUserBonusWagering(bonusId, amountWagered) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_bonuses')
      .update({
        amount_wagered: amountWagered,
        updated_at: new Date().toISOString()
      })
      .eq('id', bonusId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // League Table operations
  async getLeagueTable(season = '2024/25') {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('league_table')
      .select(`
        *,
        team:teams(name, short_name, logo_url)
      `)
      .eq('season', season)
      .order('points', { ascending: false })
      .order('goal_difference', { ascending: false })
      .order('goals_for', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async updateLeagueTable(teamId, season, tableData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('league_table')
      .upsert({
        team_id: teamId,
        season: season,
        ...tableData,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Player Statistics operations
  async getPlayerStatistics(season = '2024/25') {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('player_statistics')
      .select(`
        *,
        player:players(first_name, last_name, nationality, position),
        team:teams(name, short_name, logo_url)
      `)
      .eq('season', season)
      .order('goals', { ascending: false })
      .order('assists', { ascending: false });
    
    if (error) throw error;
    return data;
  },

  async updatePlayerStatistics(playerId, season, statsData) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('player_statistics')
      .upsert({
        player_id: playerId,
        season: season,
        ...statsData,
        updated_at: new Date().toISOString()
      })
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Session operations
  async createUserSession(userId, sessionToken, expiresAt, userAgent, ipAddress) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_sessions')
      .insert([{
        user_id: userId,
        session_token: sessionToken,
        expires_at: expiresAt,
        user_agent: userAgent,
        ip_address: ipAddress
      }])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async validateSession(sessionToken) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_sessions')
      .select(`
        *,
        user:users(id, username, email, balance, is_active)
      `)
      .eq('session_token', sessionToken)
      .eq('is_active', true)
      .gt('expires_at', new Date().toISOString())
      .single();
    
    if (error) throw error;
    return data;
  },

  async invalidateSession(sessionToken) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_sessions')
      .update({
        is_active: false,
        updated_at: new Date().toISOString()
      })
      .eq('session_token', sessionToken)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async invalidateAllUserSessions(userId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_sessions')
      .update({
        is_active: false,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', userId);
    
    if (error) throw error;
    return data;
  },

  // System Settings operations
  async getSystemSetting(key) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('system_settings')
      .select('*')
      .eq('setting_key', key)
      .single();
    
    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  async getPublicSystemSettings() {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value, setting_type')
      .eq('is_public', true);
    
    if (error) throw error;
    return data;
  },

  async updateSystemSetting(key, value) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('system_settings')
      .update({
        setting_value: value,
        updated_at: new Date().toISOString()
      })
      .eq('setting_key', key)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Audit Log operations
  async createAuditLog(entry) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('audit_log')
      .insert([entry])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  // Views operations
  async getUserSummary(userId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('user_summary')
      .select('*')
      .eq('id', userId)
      .single();
    
    if (error) throw error;
    return data;
  },

  async getActiveBets(userId) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('active_bets')
      .select('*')
      .eq('user_id', userId)
      .order('match_date', { ascending: true });
    
    if (error) throw error;
    return data;
  },

  async getRecentTransactions(userId, limit = 50) {
    this._checkSupabase();
    const { data, error } = await supabase
      .from('recent_transactions')
      .select('*')
      .eq('user_id', userId)
      .limit(limit);
    
    if (error) throw error;
    return data;
  }
};

// Real-time subscriptions
export const subscriptions = {
  // Subscribe to match updates
  subscribeToMatches(callback) {
    return supabase
      .channel('matches')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'matches' },
        callback
      )
      .subscribe();
  },

  // Subscribe to odds updates
  subscribeToOdds(callback) {
    return supabase
      .channel('odds')
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'odds' },
        callback
      )
      .subscribe();
  },

  // Subscribe to user's bet updates
  subscribeToUserBets(userId, callback) {
    return supabase
      .channel(`user_bets_${userId}`)
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'bets', filter: `user_id=eq.${userId}` },
        callback
      )
      .subscribe();
  },

  // Subscribe to user's balance updates
  subscribeToUserBalance(userId, callback) {
    return supabase
      .channel(`user_balance_${userId}`)
      .on('postgres_changes', 
        { event: 'UPDATE', schema: 'public', table: 'users', filter: `id=eq.${userId}` },
        callback
      )
      .subscribe();
  },

  // Subscribe to user's transactions
  subscribeToUserTransactions(userId, callback) {
    return supabase
      .channel(`user_transactions_${userId}`)
      .on('postgres_changes', 
        { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${userId}` },
        callback
      )
      .subscribe();
  }
};

export default { supabase, supabaseAdmin, db, subscriptions };
