// Premier League Betting Platform Server
// Node.js + Express + Supabase + M-Pesa Integration

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');

// Import database and M-Pesa modules
const { db, subscriptions } = require('./supabase.js');
const { mpesa, mpesaCallbacks } = require('./mpesa.js');

// Initialize Express app
const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", "ws:", "wss:"]
    }
  }
}));

app.use(cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  credentials: true
}));

app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW) * 60 * 1000 || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX) || 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/', limiter);

// Static files
app.use(express.static(path.join(__dirname)));

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// API Routes

// Authentication Routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, phone, password, firstName, lastName } = req.body;

    // Validation
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Username, email, and password are required' });
    }

    // Check if user already exists
    const existingUser = await db.getUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    const existingUsername = await db.getUserByUsername(username);
    if (existingUsername) {
      return res.status(400).json({ error: 'Username already taken' });
    }

    // Hash password
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(password, 12);

    // Generate referral code
    const referralCode = username.toUpperCase().slice(0, 6) + Math.random().toString(36).slice(2, 6).toUpperCase();

    // Create user
    const user = await db.createUser({
      username,
      email,
      phone,
      password_hash: hashedPassword,
      first_name: firstName,
      last_name: lastName,
      referral_code: referralCode,
      is_verified: true, // Auto-verify for demo
      is_active: true
    });

    // Create session
    const sessionToken = require('crypto').randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    await db.createUserSession(user.id, sessionToken, expiresAt, req.get('User-Agent'), req.ip);

    res.status(201).json({
      message: 'User registered successfully',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        balance: user.balance,
        bonus_balance: user.bonus_balance
      },
      token: sessionToken
    });

  } catch (error) {
    console.error('Registration Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Get user
    const user = await db.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Check password
    const bcrypt = require('bcryptjs');
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!user.is_active) {
      return res.status(401).json({ error: 'Account is disabled' });
    }

    // Create session
    const sessionToken = require('crypto').randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
    await db.createUserSession(user.id, sessionToken, expiresAt, req.get('User-Agent'), req.ip);

    // Update last login
    await db.updateUser(user.id, { last_login: new Date().toISOString() });

    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        balance: user.balance,
        bonus_balance: user.bonus_balance
      },
      token: sessionToken
    });

  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (token) {
      await db.invalidateSession(token);
    }

    res.json({ message: 'Logout successful' });

  } catch (error) {
    console.error('Logout Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Middleware to authenticate requests
const authenticateToken = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }

    const session = await db.validateSession(token);
    if (!session) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = session.user;
    req.session = session;
    next();

  } catch (error) {
    console.error('Authentication Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// User Routes
app.get('/api/user/profile', authenticateToken, async (req, res) => {
  try {
    const userSummary = await db.getUserSummary(req.user.id);
    res.json(userSummary);
  } catch (error) {
    console.error('Profile Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/user/balance', authenticateToken, async (req, res) => {
  try {
    const user = await db.getUserById(req.user.id);
    res.json({
      balance: user.balance,
      bonus_balance: user.bonus_balance
    });
  } catch (error) {
    console.error('Balance Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Teams and Matches Routes
app.get('/api/teams', async (req, res) => {
  try {
    const teams = await db.getTeams();
    res.json(teams);
  } catch (error) {
    console.error('Teams Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/matches', async (req, res) => {
  try {
    const { status, season, date_from, date_to } = req.query;
    const matches = await db.getMatches({ status, season, date_from, date_to });
    res.json(matches);
  } catch (error) {
    console.error('Matches Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/matches/:id', async (req, res) => {
  try {
    const match = await db.getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    res.json(match);
  } catch (error) {
    console.error('Match Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Odds Routes
app.get('/api/odds/match/:matchId', async (req, res) => {
  try {
    const odds = await db.getOddsByMatchId(req.params.matchId);
    res.json(odds);
  } catch (error) {
    console.error('Odds Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Betting Routes
app.post('/api/bets/place', authenticateToken, async (req, res) => {
  try {
    const { bets, totalStake, betType } = req.body;

    // Validation
    if (!bets || bets.length === 0) {
      return res.status(400).json({ error: 'No bets provided' });
    }

    if (!totalStake || totalStake < 100) {
      return res.status(400).json({ error: 'Minimum bet amount is 100 KSH' });
    }

    // Get user
    const user = await db.getUserById(req.user.id);
    if (user.balance < totalStake) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    // Calculate total odds
    let totalOdds = 1;
    for (const bet of bets) {
      totalOdds *= bet.odds;
    }

    const potentialWin = totalStake * totalOdds;

    // Create bet slip
    const betSlip = await db.createBetSlip({
      user_id: req.user.id,
      slip_type: betType || 'multiple',
      total_stake: totalStake,
      total_odds: totalOdds,
      potential_win: potentialWin,
      status: 'pending'
    });

    // Add bet slip items
    const betItems = bets.map(bet => ({
      match_id: bet.matchId,
      bet_type: bet.betType,
      selection: bet.selection,
      odds: bet.odds
    }));

    await db.addBetSlipItems(betSlip.id, betItems);

    // Update user balance
    await db.updateUserBalance(req.user.id, user.balance - totalStake);

    // Create transaction
    await db.createTransaction({
      user_id: req.user.id,
      transaction_type: 'bet',
      amount: totalStake,
      balance_before: user.balance,
      balance_after: user.balance - totalStake,
      reference_id: betSlip.id,
      status: 'completed',
      description: `Bet slip with ${bets.length} selections`
    });

    res.json({
      message: 'Bet placed successfully',
      betSlip: {
        id: betSlip.id,
        totalStake,
        totalOdds,
        potentialWin
      }
    });

  } catch (error) {
    console.error('Place Bet Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/bets', authenticateToken, async (req, res) => {
  try {
    const { status, limit } = req.query;
    const bets = await db.getUserBets(req.user.id, { status, limit });
    res.json(bets);
  } catch (error) {
    console.error('Bets Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/bets/:id/cashout', authenticateToken, async (req, res) => {
  try {
    const betId = req.params.id;
    const bet = await db.getUserBets(req.user.id, { status: 'pending' })
      .then(bets => bets.find(b => b.id === betId));

    if (!bet) {
      return res.status(404).json({ error: 'Bet not found or cannot be cashed out' });
    }

    // Check if cash out is available (30 seconds after placing bet)
    const betTime = new Date(bet.created_at);
    const now = new Date();
    const timeDiff = (now - betTime) / 1000; // seconds

    if (timeDiff < 30) {
      return res.status(400).json({ error: 'Cash out not available yet' });
    }

    // Calculate cash out amount (70% of stake)
    const cashOutAmount = bet.total_stake * 0.7;

    // Update bet status
    await db.cashOutBet(betId, cashOutAmount);

    // Update user balance
    const user = await db.getUserById(req.user.id);
    await db.updateUserBalance(req.user.id, user.balance + cashOutAmount);

    // Create transaction
    await db.createTransaction({
      user_id: req.user.id,
      transaction_type: 'cash_out',
      amount: cashOutAmount,
      balance_before: user.balance,
      balance_after: user.balance + cashOutAmount,
      reference_id: betId,
      status: 'completed',
      description: `Cash out of bet ${betId}`
    });

    res.json({
      message: 'Cash out successful',
      cashOutAmount
    });

  } catch (error) {
    console.error('Cash Out Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// M-Pesa Routes
app.post('/api/mpesa/deposit', authenticateToken, async (req, res) => {
  try {
    const { phoneNumber, amount } = req.body;

    if (!phoneNumber || !amount) {
      return res.status(400).json({ error: 'Phone number and amount are required' });
    }

    if (amount < 50) {
      return res.status(400).json({ error: 'Minimum deposit amount is 50 KSH' });
    }

    // Validate phone number
    const { mpesaUtils } = require('./mpesa.js');
    const validPhone = mpesaUtils.validatePhoneNumber(phoneNumber);
    const validAmount = mpesaUtils.formatAmount(amount);

    // Generate account reference
    const accountReference = mpesaUtils.generateAccountReference(req.user.id, 'deposit');

    // Initiate STK Push
    const result = await mpesa.initiateSTKPush(validPhone, validAmount, accountReference);

    res.json({
      message: 'Deposit initiated successfully',
      transactionId: result.transactionId,
      checkoutRequestID: result.data.CheckoutRequestID
    });

  } catch (error) {
    console.error('Deposit Error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/mpesa/withdraw', authenticateToken, async (req, res) => {
  try {
    const { phoneNumber, amount } = req.body;

    if (!phoneNumber || !amount) {
      return res.status(400).json({ error: 'Phone number and amount are required' });
    }

    if (amount < 50) {
      return res.status(400).json({ error: 'Minimum withdrawal amount is 50 KSH' });
    }

    // Check user balance
    const user = await db.getUserById(req.user.id);
    if (user.balance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    // Validate phone number
    const { mpesaUtils } = require('./mpesa.js');
    const validPhone = mpesaUtils.validatePhoneNumber(phoneNumber);
    const validAmount = mpesaUtils.formatAmount(amount);

    // Generate account reference
    const accountReference = mpesaUtils.generateAccountReference(req.user.id, 'withdrawal');

    // Initiate B2C payment
    const result = await mpesa.initiateB2C({
      userId: req.user.id,
      phoneNumber: validPhone,
      amount: validAmount,
      accountReference,
      remarks: 'Withdrawal',
      occasion: 'Withdrawal'
    });

    // Hold the amount from user balance (will be updated on callback)
    await db.updateUserBalance(req.user.id, user.balance - amount);

    res.json({
      message: 'Withdrawal initiated successfully',
      transactionId: result.transactionId,
      originatorConversationID: result.data.OriginatorConversationID
    });

  } catch (error) {
    console.error('Withdrawal Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// M-Pesa Callback Routes
app.post('/api/mpesa/callback/stk', async (req, res) => {
  try {
    await mpesaCallbacks.handleSTKCallback(req.body);
    res.json({ ResultCode: 0, ResultDesc: 'Success' });
  } catch (error) {
    console.error('STK Callback Error:', error);
    res.json({ ResultCode: 1, ResultDesc: 'Failed' });
  }
});

app.post('/api/mpesa/callback/b2c', async (req, res) => {
  try {
    await mpesaCallbacks.handleB2CCallback(req.body);
    res.json({ ResultCode: 0, ResultDesc: 'Success' });
  } catch (error) {
    console.error('B2C Callback Error:', error);
    res.json({ ResultCode: 1, ResultDesc: 'Failed' });
  }
});

app.post('/api/mpesa/callback/c2b/confirmation', async (req, res) => {
  try {
    await mpesaCallbacks.handleC2BConfirmation(req.body);
    res.json({ ResultCode: 0, ResultDesc: 'Success' });
  } catch (error) {
    console.error('C2B Confirmation Error:', error);
    res.json({ ResultCode: 1, ResultDesc: 'Failed' });
  }
});

app.post('/api/mpesa/callback/c2b/validation', async (req, res) => {
  try {
    const result = await mpesaCallbacks.handleC2BValidation(req.body);
    res.json(result);
  } catch (error) {
    console.error('C2B Validation Error:', error);
    res.json({ ResultCode: 1, ResultDesc: 'Failed' });
  }
});

// Transactions Routes
app.get('/api/transactions', authenticateToken, async (req, res) => {
  try {
    const { type, limit } = req.query;
    const transactions = await db.getUserTransactions(req.user.id, { type, limit });
    res.json(transactions);
  } catch (error) {
    console.error('Transactions Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Bonuses Routes
app.get('/api/bonuses', authenticateToken, async (req, res) => {
  try {
    const bonuses = await db.getUserBonuses(req.user.id, { active_only: true });
    res.json(bonuses);
  } catch (error) {
    console.error('Bonuses Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/bonuses/available', async (req, res) => {
  try {
    const bonuses = await db.getActiveBonuses();
    res.json(bonuses);
  } catch (error) {
    console.error('Available Bonuses Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// League Table Routes
app.get('/api/league-table', async (req, res) => {
  try {
    const { season } = req.query;
    const leagueTable = await db.getLeagueTable(season);
    res.json(leagueTable);
  } catch (error) {
    console.error('League Table Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Player Statistics Routes
app.get('/api/player-stats', async (req, res) => {
  try {
    const { season } = req.query;
    const playerStats = await db.getPlayerStatistics(season);
    res.json(playerStats);
  } catch (error) {
    console.error('Player Stats Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// System Settings Routes
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await db.getPublicSystemSettings();
    res.json(settings);
  } catch (error) {
    console.error('Settings Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Socket.IO for real-time updates
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Join user room for personalized updates
  socket.on('join-user-room', (userId) => {
    socket.join(`user_${userId}`);
    console.log(`User ${userId} joined room`);
  });

  // Subscribe to live odds updates
  socket.on('subscribe-odds', () => {
    socket.join('odds_updates');
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Real-time updates with Supabase subscriptions
const setupRealtimeSubscriptions = () => {
  // Subscribe to match updates
  subscriptions.subscribeToMatches((payload) => {
    io.emit('match-update', payload);
  });

  // Subscribe to odds updates
  subscriptions.subscribeToOdds((payload) => {
    io.to('odds_updates').emit('odds-update', payload);
  });
};

// Scheduled tasks
cron.schedule('*/30 * * * * *', async () => {
  // Update live odds every 30 seconds
  try {
    await updateLiveOdds();
  } catch (error) {
    console.error('Odds Update Error:', error);
  }
});

cron.schedule('*/5 * * * *', async () => {
  // Update match scores every 5 minutes
  try {
    await updateMatchScores();
  } catch (error) {
    console.error('Match Scores Update Error:', error);
  }
});

cron.schedule('0 0 * * *', async () => {
  // Daily tasks at midnight
  try {
    await expireBonuses();
    await generateDailyReports();
  } catch (error) {
    console.error('Daily Tasks Error:', error);
  }
});

// Helper functions for scheduled tasks
async function updateLiveOdds() {
  // Simulate odds updates for live matches
  const liveMatches = await db.getMatches({ status: 'live' });
  
  for (const match of liveMatches) {
    const currentOdds = await db.getOddsByMatchId(match.id);
    if (currentOdds) {
      // Simulate small odds changes
      const homeOddsChange = (Math.random() - 0.5) * 0.1;
      const awayOddsChange = (Math.random() - 0.5) * 0.1;
      const drawOddsChange = (Math.random() - 0.5) * 0.1;

      await db.updateOdds(match.id, {
        home_win_odds: Math.max(1.1, currentOdds.home_win_odds + homeOddsChange),
        away_win_odds: Math.max(1.1, currentOdds.away_win_odds + awayOddsChange),
        draw_odds: Math.max(1.1, currentOdds.draw_odds + drawOddsChange)
      });
    }
  }
}

async function updateMatchScores() {
  // Simulate score updates for live matches
  const liveMatches = await db.getMatches({ status: 'live' });
  
  for (const match of liveMatches) {
    // Random chance to update scores
    if (Math.random() > 0.7) {
      const homeScoreChange = Math.random() > 0.8 ? 1 : 0;
      const awayScoreChange = Math.random() > 0.8 ? 1 : 0;
      
      await db.updateMatch(match.id, {
        home_score: match.home_score + homeScoreChange,
        away_score: match.away_score + awayScoreChange,
        minute: match.minute + 5
      });
    }
  }
}

async function expireBonuses() {
  // Expire old bonuses
  const expiredBonuses = await db.getUserBonuses(null, { 
    status: 'active',
    expired_only: true 
  });
  
  for (const bonus of expiredBonuses) {
    await db.updateUserBonus(bonus.id, { status: 'expired' });
  }
}

async function generateDailyReports() {
  // Generate daily betting reports
  console.log('Generating daily reports...');
}

// Start server
const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  
  // Setup real-time subscriptions
  setupRealtimeSubscriptions();
  
  // Check M-Pesa configuration
  const { mpesaUtils } = require('./mpesa.js');
  const mpesaStatus = mpesaUtils.getConfigStatus();
  console.log('M-Pesa Configuration:', mpesaStatus);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
});

module.exports = app;
