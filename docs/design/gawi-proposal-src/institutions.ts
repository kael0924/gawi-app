/* Sample institution list for the proposal only. The app seeds the real list from the BSP directory of
   supervised banks / e-money issuers and the InstaPay / PESONet participant lists (plan §7). */
export type Institution = {
  id: string; name: string; short: string;
  type: 'ewallet' | 'digital' | 'bank' | 'card' | 'bnpl' | 'gov' | 'other';
  aliases: string[]; suggests: 'Asset' | 'Liability';
};
const I = (id: string, name: string, short: string, type: Institution['type'], aliases: string[] = [], suggests: Institution['suggests'] = 'Asset'): Institution => ({ id, name, short, type, aliases, suggests });

export const INSTITUTIONS: Institution[] = [
  I('gcash', 'GCash', 'GC', 'ewallet', ['g-cash', 'globe', 'mynt']),
  I('maya', 'Maya', 'MY', 'ewallet', ['paymaya']),
  I('shopeepay', 'ShopeePay', 'SP', 'ewallet', ['shopee']),
  I('grabpay', 'GrabPay', 'GP', 'ewallet', ['grab']),
  I('coinsph', 'Coins.ph', 'CO', 'ewallet', ['coins']),
  I('gotyme', 'GoTyme Bank', 'GT', 'digital', ['gotyme', 'go tyme']),
  I('mayabank', 'Maya Bank', 'MB', 'digital', ['maya savings']),
  I('tonik', 'Tonik', 'TN', 'digital', ['tonik digital bank']),
  I('uniondigital', 'UnionDigital Bank', 'UD', 'digital', ['union digital']),
  I('seabank', 'SeaBank', 'SB', 'digital', ['sea bank']),
  I('cimb', 'CIMB Bank Philippines', 'CI', 'digital', ['cimb']),
  I('bdo', 'BDO Unibank', 'BDO', 'bank', ['banco de oro']),
  I('bpi', 'Bank of the Philippine Islands', 'BPI', 'bank', ['bpi']),
  I('metrobank', 'Metrobank', 'MBT', 'bank', ['metropolitan bank']),
  I('landbank', 'Land Bank of the Philippines', 'LBP', 'bank', ['landbank']),
  I('pnb', 'Philippine National Bank', 'PNB', 'bank', ['pnb']),
  I('securitybank', 'Security Bank', 'SEC', 'bank', ['secb']),
  I('unionbank', 'UnionBank of the Philippines', 'UB', 'bank', ['unionbank', 'ubp']),
  I('rcbc', 'RCBC', 'RC', 'bank', ['rizal commercial banking']),
  I('chinabank', 'China Banking Corporation', 'CBC', 'bank', ['chinabank']),
  I('eastwest', 'EastWest Bank', 'EW', 'bank', ['east west']),
  I('psbank', 'PSBank', 'PS', 'bank', ['philippine savings bank']),
  I('bdo-cc', 'BDO credit card', 'BDO', 'card', ['bdo mastercard', 'bdo visa'], 'Liability'),
  I('bpi-cc', 'BPI credit card', 'BPI', 'card', ['bpi visa', 'bpi amore'], 'Liability'),
  I('metrobank-cc', 'Metrobank credit card', 'MBT', 'card', [], 'Liability'),
  I('spaylater', 'SPayLater', 'SL', 'bnpl', ['shopee paylater'], 'Liability'),
  I('billease', 'BillEase', 'BE', 'bnpl', ['bill ease'], 'Liability'),
  I('homecredit', 'Home Credit', 'HC', 'bnpl', [], 'Liability'),
  I('atome', 'Atome', 'AT', 'bnpl', [], 'Liability'),
  I('sss', 'SSS', 'SSS', 'gov', ['social security system', 'salary loan'], 'Liability'),
  I('pagibig', 'Pag-IBIG Fund', 'PI', 'gov', ['hdmf', 'pagibig'], 'Liability'),
  I('gsis', 'GSIS', 'GS', 'gov', ['government service insurance'], 'Liability'),
  I('cash', 'Cash', 'CA', 'other', ['wallet', 'pera']),
];
