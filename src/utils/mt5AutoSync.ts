import {
  EntryCategory,
  TradeDirection,
  TradingEntry,
  TradingSession,
} from '../types/trading';
import { getTodayISO } from './tradingMath';

export interface MT5SyncedTradePayload {
  ticket: string;
  symbol: string;
  type: 'BUY' | 'SELL' | 'DEPOSIT' | 'WITHDRAWAL';
  volume: number;
  openPrice: number;
  closePrice: number;
  profit: number;
  commission: number;
  swap: number;
  openTime: string;
  closeTime: string;
  account?: string;
  broker?: string;
  comment?: string;
  receivedAt?: string;
}

export interface MT5AutoSyncConfig {
  syncKey: string;
  enabled: boolean;
  goldOnly: boolean;
  includeCashflow: boolean;
  autoImport: boolean;
}

const STORAGE_CONFIG_KEY = 'xauusd_mt5_autosync_config_v1';

export function generateMT5SyncKey(): string {
  const bytes = new Uint8Array(15);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `mt5_${hex}`;
}

export function loadMT5AutoSyncConfig(): MT5AutoSyncConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MT5AutoSyncConfig>;
      if (parsed && typeof parsed.syncKey === 'string' && parsed.syncKey.trim().length >= 12) {
        return {
          syncKey: parsed.syncKey.trim(),
          enabled: parsed.enabled !== false,
          goldOnly: parsed.goldOnly !== false,
          includeCashflow: parsed.includeCashflow !== false,
          autoImport: parsed.autoImport !== false,
        };
      }
    }
  } catch {
    // ignore
  }
  const initial: MT5AutoSyncConfig = {
    syncKey: generateMT5SyncKey(),
    enabled: true,
    goldOnly: true,
    includeCashflow: true,
    autoImport: true,
  };
  saveMT5AutoSyncConfig(initial);
  return initial;
}

export function saveMT5AutoSyncConfig(cfg: MT5AutoSyncConfig): void {
  try {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function isGoldSymbol(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s.includes('XAU') || s.includes('GOLD');
}

function inferTradingSession(hour: number): TradingSession {
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return TradingSession.LONDON;
  if (hour >= 0 && hour < 8) return TradingSession.ASIAN;
  if (hour >= 8 && hour < 13) return TradingSession.LONDON;
  if (hour >= 13 && hour < 17) return TradingSession.OVERLAP;
  return TradingSession.NEW_YORK;
}

function extractDateAndHour(rawTime: string): { date: string; hour: number } {
  const cleaned = String(rawTime || '').trim();
  const m = cleaned.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const hour = m[4] !== undefined ? Math.min(23, Math.max(0, Number(m[4]))) : -1;
    return { date, hour };
  }
  return { date: getTodayISO(), hour: -1 };
}

function sanitizeId(raw: string, fallbackPrefix = 'mt5'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

export function convertSyncedPayloadToEntry(
  payload: MT5SyncedTradePayload,
  accountId: string,
): TradingEntry {
  const id = sanitizeId(`mt5-tkt-${payload.ticket}`, 'mt5-tkt');
  const { date, hour } = extractDateAndHour(payload.closeTime || payload.openTime);

  if (payload.type === 'DEPOSIT' || payload.type === 'WITHDRAWAL') {
    const isDeposit = payload.type === 'DEPOSIT' || payload.profit >= 0;
    return {
      id,
      accountId,
      date,
      category: isDeposit ? EntryCategory.DEPOSIT : EntryCategory.WITHDRAWAL,
      direction: TradeDirection.NONE,
      session: TradingSession.GENERAL,
      lotSize: 0,
      grossAmount: isDeposit ? Math.abs(payload.profit) : -Math.abs(payload.profit),
      fee: 0,
      setup: isDeposit ? 'ដាក់ប្រាក់ MT5 Auto' : 'ដកប្រាក់ MT5 Auto',
      note: `MT5 #${payload.ticket}${payload.comment ? ` · ${payload.comment}` : ''}`.slice(0, 500),
      emotion: '',
      mistakeTag: '',
      chartUrl: '',
    };
  }

  const direction = payload.type === 'SELL' ? TradeDirection.SELL : TradeDirection.BUY;
  const netFeeImpact = (Number(payload.commission) || 0) + (Number(payload.swap) || 0);
  let grossAmount = Number((Number(payload.profit) || 0).toFixed(2));
  let fee = 0;
  if (netFeeImpact <= 0) {
    fee = Number(Math.abs(netFeeImpact).toFixed(2));
  } else {
    grossAmount = Number((grossAmount + netFeeImpact).toFixed(2));
    fee = 0;
  }

  const entryPrice = Number(payload.openPrice) > 0 ? Number(payload.openPrice) : undefined;
  const exitPrice = Number(payload.closePrice) > 0 ? Number(payload.closePrice) : undefined;
  let pips: number | undefined;
  if (isGoldSymbol(payload.symbol) && entryPrice && exitPrice) {
    const diff = direction === TradeDirection.BUY ? exitPrice - entryPrice : entryPrice - exitPrice;
    pips = Math.round(diff * 10);
  }

  return {
    id,
    accountId,
    date,
    category: EntryCategory.TRADE,
    direction,
    session: inferTradingSession(hour),
    lotSize: Number((Number(payload.volume) || 0).toFixed(2)),
    ...(entryPrice ? { entryPrice } : {}),
    ...(exitPrice ? { exitPrice } : {}),
    ...(pips !== undefined ? { pips } : {}),
    grossAmount,
    fee,
    setup: 'MT5 Auto Sync',
    note: `${payload.symbol} · #${payload.ticket}${payload.comment ? ` · ${payload.comment}` : ''}`.slice(
      0,
      500,
    ),
    emotion: '',
    mistakeTag: '',
    chartUrl: '',
  };
}

export function buildMql5ExpertAdvisor(webhookUrl: string, syncKey: string): string {
  const safeUrl = webhookUrl.replace(/"/g, '\\"');
  const safeKey = syncKey.replace(/"/g, '\\"');
  return `//+------------------------------------------------------------------+
//|                                     XAUUSD_Journal_AutoSync.mq5  |
//|                    Auto Sync Closed Trades -> XAUUSD Pro Journal |
//+------------------------------------------------------------------+
#property copyright "XAUUSD Pro Journal"
#property version   "1.00"
#property strict

input string InpWebhookUrl     = "${safeUrl}"; // Journal Webhook URL
input string InpSyncKey        = "${safeKey}"; // Your Secret Sync Key
input int    InpHistoryDays    = 7;            // Initial sync lookback days
input int    InpPollSeconds    = 15;           // Backup sync check interval (sec)
input bool   InpIncludeBalance = true;         // Also sync Deposit/Withdrawal
input bool   InpResyncAllNow   = false;        // Set true once to re-send lookback days

string g_checkpointVar;
ulong  g_lastDealTicket = 0;

string EscapeJson(string s)
{
   StringReplace(s, "\\\\", "\\\\\\\\");
   StringReplace(s, "\\"", "\\\\\\"");
   StringReplace(s, "\\r", " ");
   StringReplace(s, "\\n", " ");
   return s;
}

int OnInit()
{
   g_checkpointVar = "XAUUSD_JOURNAL_LAST_DEAL_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN));
   if(InpResyncAllNow)
   {
      g_lastDealTicket = 0;
   }
   else if(GlobalVariableCheck(g_checkpointVar))
   {
      g_lastDealTicket = (ulong)GlobalVariableGet(g_checkpointVar);
   }

   EventSetTimer(MathMax(5, InpPollSeconds));
   SyncClosedDeals(true);
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTimer()
{
   SyncClosedDeals(false);
}

void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
{
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD)
   {
      SyncClosedDeals(false);
   }
}

bool PostJsonBatch(string tradesJson)
{
   string payload = StringFormat(
      "{\\"syncKey\\":\\"%s\\",\\"source\\":\\"MT5 EA\\",\\"account\\":\\"%I64d\\",\\"broker\\":\\"%s\\",\\"trades\\":[%s]}",
      EscapeJson(InpSyncKey),
      AccountInfoInteger(ACCOUNT_LOGIN),
      EscapeJson(AccountInfoString(ACCOUNT_COMPANY)),
      tradesJson
   );

   char postData[];
   char resultData[];
   string resultHeaders;
   int len = StringToCharArray(payload, postData, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0) ArrayResize(postData, len - 1);

   string headers = "Content-Type: application/json\\r\\nX-Sync-Key: " + InpSyncKey + "\\r\\n";
   ResetLastError();
   int status = WebRequest("POST", InpWebhookUrl, headers, 5000, postData, resultData, resultHeaders);

   if(status >= 200 && status < 300)
   {
      Print("[XAUUSD Journal] Auto-Synced successfully (HTTP ", status, ")");
      return true;
   }

   int err = GetLastError();
   if(err == 4060 || status == -1)
   {
      Print("[XAUUSD Journal] Enable WebRequest in MT5: Tools -> Options -> Expert Advisors -> Allow WebRequest for: ", InpWebhookUrl);
   }
   else
   {
      Print("[XAUUSD Journal] Sync failed HTTP ", status, " err=", err, " resp=", CharArrayToString(resultData));
   }
   return false;
}

void FindEntryDetails(ulong positionId, double &openPrice, datetime &openTime, double &entryComm, string &origSide)
{
   openPrice = 0.0;
   openTime = 0;
   entryComm = 0.0;
   origSide = "";

   if(positionId == 0) return;
   if(!HistorySelectByPosition(positionId)) return;

   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong dTicket = HistoryDealGetTicket(i);
      if(dTicket == 0) continue;
      long entryType = HistoryDealGetInteger(dTicket, DEAL_ENTRY);
      if(entryType == DEAL_ENTRY_IN)
      {
         if(openPrice <= 0.0) openPrice = HistoryDealGetDouble(dTicket, DEAL_PRICE);
         if(openTime == 0) openTime = (datetime)HistoryDealGetInteger(dTicket, DEAL_TIME);
         entryComm += HistoryDealGetDouble(dTicket, DEAL_COMMISSION);
         long dType = HistoryDealGetInteger(dTicket, DEAL_TYPE);
         origSide = (dType == DEAL_TYPE_SELL) ? "SELL" : "BUY";
      }
   }
}

void SyncClosedDeals(bool isInitial)
{
   datetime toTime = TimeCurrent() + 60;
   datetime fromTime = TimeCurrent() - (MathMax(1, InpHistoryDays) * 86400);
   if(!HistorySelect(fromTime, toTime)) return;

   int total = HistoryDealsTotal();
   if(total == 0) return;

   string batch = "";
   int count = 0;
   ulong maxTicketInBatch = g_lastDealTicket;

   for(int i = 0; i < total; i++)
   {
      ulong dealTicket = HistoryDealGetTicket(i);
      if(dealTicket == 0 || dealTicket <= g_lastDealTicket) continue;

      long dealType  = HistoryDealGetInteger(dealTicket, DEAL_TYPE);
      long dealEntry = HistoryDealGetInteger(dealTicket, DEAL_ENTRY);

      if(dealType == DEAL_TYPE_BALANCE)
      {
         if(!InpIncludeBalance) continue;
         double amount = HistoryDealGetDouble(dealTicket, DEAL_PROFIT);
         if(MathAbs(amount) < 0.0001) continue;
         datetime t = (datetime)HistoryDealGetInteger(dealTicket, DEAL_TIME);
         string cmt = HistoryDealGetString(dealTicket, DEAL_COMMENT);
         string bType = (amount >= 0) ? "DEPOSIT" : "WITHDRAWAL";
         string item = StringFormat(
            "{\\"ticket\\":\\"%I64u\\",\\"symbol\\":\\"BALANCE\\",\\"type\\":\\"%s\\",\\"volume\\":0,\\"openPrice\\":0,\\"closePrice\\":0,\\"profit\\":%.2f,\\"commission\\":0,\\"swap\\":0,\\"closeTime\\":\\"%s\\",\\"comment\\":\\"%s\\"}",
            dealTicket, bType, amount, TimeToString(t, TIME_DATE|TIME_SECONDS), EscapeJson(cmt)
         );
         if(count > 0) batch += ",";
         batch += item;
         count++;
         if(dealTicket > maxTicketInBatch) maxTicketInBatch = dealTicket;
         continue;
      }

      if(dealType != DEAL_TYPE_BUY && dealType != DEAL_TYPE_SELL) continue;
      if(dealEntry != DEAL_ENTRY_OUT && dealEntry != DEAL_ENTRY_OUT_BY && dealEntry != DEAL_ENTRY_INOUT) continue;

      string symbol     = HistoryDealGetString(dealTicket, DEAL_SYMBOL);
      double volume     = HistoryDealGetDouble(dealTicket, DEAL_VOLUME);
      double closePrice = HistoryDealGetDouble(dealTicket, DEAL_PRICE);
      double profit     = HistoryDealGetDouble(dealTicket, DEAL_PROFIT);
      double exitComm   = HistoryDealGetDouble(dealTicket, DEAL_COMMISSION);
      double swap       = HistoryDealGetDouble(dealTicket, DEAL_SWAP);
      datetime closeTm  = (datetime)HistoryDealGetInteger(dealTicket, DEAL_TIME);
      ulong posId       = (ulong)HistoryDealGetInteger(dealTicket, DEAL_POSITION_ID);
      string comment    = HistoryDealGetString(dealTicket, DEAL_COMMENT);

      double openPrice = 0.0, entryComm = 0.0;
      datetime openTm = 0;
      string origSide = "";
      FindEntryDetails(posId, openPrice, openTm, entryComm, origSide);
      if(origSide == "")
      {
         // Closing deal type is opposite of opening direction
         origSide = (dealType == DEAL_TYPE_BUY) ? "SELL" : "BUY";
      }

      double totalComm = entryComm + exitComm;
      string openStr = (openTm > 0) ? TimeToString(openTm, TIME_DATE|TIME_SECONDS) : "";
      string closeStr = TimeToString(closeTm, TIME_DATE|TIME_SECONDS);

      string item = StringFormat(
         "{\\"ticket\\":\\"%I64u\\",\\"symbol\\":\\"%s\\",\\"type\\":\\"%s\\",\\"volume\\":%.2f,\\"openPrice\\":%.5f,\\"closePrice\\":%.5f,\\"profit\\":%.2f,\\"commission\\":%.2f,\\"swap\\":%.2f,\\"openTime\\":\\"%s\\",\\"closeTime\\":\\"%s\\",\\"comment\\":\\"%s\\"}",
         dealTicket, EscapeJson(symbol), origSide, volume, openPrice, closePrice, profit, totalComm, swap, openStr, closeStr, EscapeJson(comment)
      );

      if(count > 0) batch += ",";
      batch += item;
      count++;
      if(dealTicket > maxTicketInBatch) maxTicketInBatch = dealTicket;

      if(count >= 40)
      {
         if(!PostJsonBatch(batch)) return;
         g_lastDealTicket = maxTicketInBatch;
         GlobalVariableSet(g_checkpointVar, (double)g_lastDealTicket);
         batch = "";
         count = 0;
      }
   }

   if(count > 0)
   {
      if(PostJsonBatch(batch))
      {
         g_lastDealTicket = maxTicketInBatch;
         GlobalVariableSet(g_checkpointVar, (double)g_lastDealTicket);
      }
   }
   else if(isInitial)
   {
      PostJsonBatch("");
   }
}
`;
}

export function buildPythonBridgeScript(webhookUrl: string, syncKey: string): string {
  const safeUrl = webhookUrl.replace(/"/g, '\\"');
  const safeKey = syncKey.replace(/"/g, '\\"');
  return `"""
XAUUSD Pro Journal — MT5 Desktop / Windows VPS Auto-Sync Bridge
Requires: pip install MetaTrader5 requests
Keep your MT5 terminal logged in and run this script on your PC or VPS.
"""
import json
import os
import time
from datetime import datetime, timedelta
import requests
import MetaTrader5 as mt5

WEBHOOK_URL = "${safeUrl}"
SYNC_KEY = "${safeKey}"
LOOKBACK_DAYS = 14
POLL_SECONDS = 5
INCLUDE_BALANCE = True
STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "mt5_synced_tickets.json")


def load_sent_tickets():
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                return set(str(x) for x in json.load(f))
        except Exception:
            pass
    return set()


def save_sent_tickets(tickets):
    try:
        recent = list(tickets)[-5000:]
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(recent, f)
    except Exception:
        pass


def send_heartbeat(account_info):
    try:
        requests.post(
            WEBHOOK_URL,
            headers={"X-Sync-Key": SYNC_KEY},
            json={
                "syncKey": SYNC_KEY,
                "ping": True,
                "source": "MT5 Python Bridge",
                "account": str(account_info.login),
                "broker": str(account_info.company),
            },
            timeout=10,
        )
    except Exception:
        pass


def collect_closed_trades(sent_tickets):
    date_to = datetime.now() + timedelta(days=1)
    date_from = datetime.now() - timedelta(days=LOOKBACK_DAYS)
    deals = mt5.history_deals_get(date_from, date_to)
    if deals is None:
        return []

    by_position = {}
    for d in deals:
        pos_id = getattr(d, "position_id", 0)
        if pos_id:
            by_position.setdefault(pos_id, []).append(d)

    payloads = []
    for d in deals:
        ticket_str = str(d.ticket)
        if ticket_str in sent_tickets:
            continue

        if d.type == mt5.DEAL_TYPE_BALANCE:
            if not INCLUDE_BALANCE or abs(d.profit) < 0.0001:
                continue
            payloads.append({
                "ticket": ticket_str,
                "symbol": "BALANCE",
                "type": "DEPOSIT" if d.profit >= 0 else "WITHDRAWAL",
                "volume": 0,
                "openPrice": 0,
                "closePrice": 0,
                "profit": round(float(d.profit), 2),
                "commission": 0,
                "swap": 0,
                "closeTime": datetime.fromtimestamp(d.time).strftime("%Y-%m-%d %H:%M:%S"),
                "comment": d.comment or "",
            })
            continue

        if d.type not in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL):
            continue
        if d.entry not in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY, mt5.DEAL_ENTRY_INOUT):
            continue

        pos_deals = by_position.get(d.position_id, [])
        in_deals = [x for x in pos_deals if x.entry == mt5.DEAL_ENTRY_IN]
        open_price = float(in_deals[0].price) if in_deals else 0.0
        open_time = (
            datetime.fromtimestamp(in_deals[0].time).strftime("%Y-%m-%d %H:%M:%S")
            if in_deals
            else ""
        )
        entry_comm = sum(float(x.commission) for x in in_deals)
        orig_side = (
            ("SELL" if in_deals[0].type == mt5.DEAL_TYPE_SELL else "BUY")
            if in_deals
            else ("SELL" if d.type == mt5.DEAL_TYPE_BUY else "BUY")
        )

        payloads.append({
            "ticket": ticket_str,
            "symbol": d.symbol,
            "type": orig_side,
            "volume": round(float(d.volume), 2),
            "openPrice": round(open_price, 5),
            "closePrice": round(float(d.price), 5),
            "profit": round(float(d.profit), 2),
            "commission": round(entry_comm + float(d.commission), 2),
            "swap": round(float(d.swap), 2),
            "openTime": open_time,
            "closeTime": datetime.fromtimestamp(d.time).strftime("%Y-%m-%d %H:%M:%S"),
            "comment": d.comment or "",
        })

    return payloads


def main():
    if not mt5.initialize():
        print("Failed to connect to MT5 terminal:", mt5.last_error())
        return

    acc = mt5.account_info()
    print(f"Connected to MT5 #{acc.login} ({acc.company}) -> Auto-Syncing every {POLL_SECONDS}s...")
    sent_tickets = load_sent_tickets()
    send_heartbeat(acc)

    last_ping = time.time()
    while True:
        try:
            trades = collect_closed_trades(sent_tickets)
            if trades:
                for i in range(0, len(trades), 50):
                    batch = trades[i : i + 50]
                    resp = requests.post(
                        WEBHOOK_URL,
                        headers={"X-Sync-Key": SYNC_KEY},
                        json={
                            "syncKey": SYNC_KEY,
                            "source": "MT5 Python Bridge",
                            "account": str(acc.login),
                            "broker": str(acc.company),
                            "trades": batch,
                        },
                        timeout=15,
                    )
                    if resp.ok:
                        for item in batch:
                            sent_tickets.add(item["ticket"])
                        save_sent_tickets(sent_tickets)
                        print(f"[{datetime.now().strftime('%H:%M:%S')}] Synced {len(batch)} closed deal(s)!")
                    else:
                        print("Server returned error:", resp.status_code, resp.text)
            elif time.time() - last_ping >= 60:
                send_heartbeat(acc)
                last_ping = time.time()
        except Exception as exc:
            print("Sync loop warning:", exc)

        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
`;
}

export function buildWindowsBatLauncher(): string {
  return `@echo off
title XAUUSD Pro Journal - MT5 Auto Sync
echo Installing/checking required Python packages...
pip install -q MetaTrader5 requests
echo Starting MT5 Auto-Sync Bridge...
python "%~dp0mt5_auto_sync.py"
pause
`;
}
