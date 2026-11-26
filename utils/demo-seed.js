/* ==========================================================================
   CONSTRUCT PRO — Optional On-Demand Sample Project Seeder
   Only runs when explicitly triggered by the user from empty Dashboard state.
   ========================================================================== */

import { ProjectsRepo, MaterialsRepo, LabourRepo, PaymentsRepo, ExpensesRepo } from '../database/repositories.js';

function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function seedSampleProject() {
  const proj = await ProjectsRepo.save({
    houseNumber: 'Plot 42-B',
    name: '1 Kanal Modern Residence',
    clientName: 'Tariq Mahmood Khan',
    clientPhone: '0300-4129876',
    location: 'Lahore',
    phaseBlock: 'DHA Phase 6, Block H, Street 14',
    startDate: daysAgoISO(65),
    expectedCompletionDate: daysAgoISO(-180),
    estimatedBudget: 18500000,
    status: 'active',
    description: 'Grey structure & finishing for 1 Kanal contemporary residence including basement, ground, and first floor.',
    notes: 'Sample project created for local preview. Edit or delete anytime.',
  });

  await MaterialsRepo.save({
    projectId: proj.id,
    name: 'DG Khan OPC Cement',
    category: 'cement',
    quantity: 350,
    unit: 'bags',
    unitPrice: 1380,
    purchaseDate: daysAgoISO(24),
    supplier: 'Al-Madina Building Store',
    paymentStatus: 'paid',
    description: 'First floor slab pouring batch',
  });

  await MaterialsRepo.save({
    projectId: proj.id,
    name: 'Amreli Steel Saria (60 Grade)',
    category: 'steel',
    quantity: 4.5,
    unit: 'tons',
    unitPrice: 268000,
    purchaseDate: daysAgoISO(19),
    supplier: 'Lahore Iron & Steel Traders',
    paymentStatus: 'partial',
    paidAmount: 950000,
    description: 'Beam & column reinforcement bars',
  });

  await MaterialsRepo.save({
    projectId: proj.id,
    name: 'Awwal Class Clay Bricks',
    category: 'bricks',
    quantity: 22000,
    unit: 'pieces',
    unitPrice: 18.5,
    purchaseDate: daysAgoISO(12),
    supplier: 'Ravi Kiln Suppliers',
    paymentStatus: 'paid',
    description: 'Boundary wall & upper masonry',
  });

  const mason = await LabourRepo.save({
    projectId: proj.id,
    name: 'Ustad Muhammad Aslam',
    designation: 'Head Mason (Raj Mistri)',
    phone: '0321-4455102',
    wageType: 'daily',
    dailyWage: 2800,
    workingDays: 18,
    notes: 'Supervising brickwork & plaster finish',
  });

  const helper = await LabourRepo.save({
    projectId: proj.id,
    name: 'Rashid Ali',
    designation: 'Site Labourer (Mazdoor)',
    phone: '0345-8871204',
    wageType: 'daily',
    dailyWage: 1500,
    workingDays: 20,
    notes: 'Mixing & curing crew',
  });

  await PaymentsRepo.save({
    projectId: proj.id,
    workerId: mason.id,
    paymentDate: daysAgoISO(15),
    paymentType: 'advance',
    amount: 15000,
    paymentMethod: 'cash',
    description: 'Initial site advance',
  });

  await PaymentsRepo.save({
    projectId: proj.id,
    workerId: mason.id,
    paymentDate: daysAgoISO(4),
    paymentType: 'wage',
    amount: 25000,
    paymentMethod: 'easypaisa',
    description: 'Weekly wage settlement',
  });

  await PaymentsRepo.save({
    projectId: proj.id,
    workerId: helper.id,
    paymentDate: daysAgoISO(3),
    paymentType: 'wage',
    amount: 24000,
    paymentMethod: 'cash',
    description: '16 days cleared wages',
  });

  await ExpensesRepo.save({
    projectId: proj.id,
    date: daysAgoISO(10),
    category: 'equipment_rental',
    description: 'Steel shuttering & mixer machine rental (10 days)',
    amount: 42000,
    paymentMethod: 'cash',
    notes: 'Slab shuttering package',
  });

  await ExpensesRepo.save({
    projectId: proj.id,
    date: daysAgoISO(2),
    category: 'transportation',
    description: 'Tractor trolley & loading freight charges',
    amount: 11500,
    paymentMethod: 'cash',
  });

  await ExpensesRepo.save({
    projectId: proj.id,
    date: daysAgoISO(0),
    category: 'food',
    description: 'Site tea & afternoon crew refreshments',
    amount: 2800,
    paymentMethod: 'cash',
  });

  return proj;
}
