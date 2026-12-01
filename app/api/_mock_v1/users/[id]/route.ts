import { db } from "@/lib/server/db";
import { ok, fail, requireAuth } from "@/lib/server/api";

async function updateUserHandler(
	request: Request,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { profile, error } = await requireAuth("users.update");
	if (error) return error;
	const { id } = await params;
	const user = db.users.find(
		(u) => String(u.id) === String(id) && u.companyId === profile.companyId,
	);
	if (!user) return fail("User not found", "NOT_FOUND", 404);
	const body = await request.json();

	const updatableFields = [
		"username",
		"email",
		"firstName",
		"lastName",
		"firstname",
		"lastname",
		"nickName",
		"gender",
		"dob",
		"initial",
		"phone",
		"primaryPhone",
		"secondaryPhone",
		"emergencyPhone",
		"address",
		"position",
		"employeeCode",
		"employmentDate",
		"divisionId",
		"departmentId",
		"bio",
		"remark",
		"imageUrl",
		"avatarUrl",
		"avatarKey",
		"status",
		"isOrdering",
		"isCompletedSetup",
		"completedSetup",
	];

	for (const field of updatableFields) {
		if (body[field] !== undefined) {
			(user as any)[field] = body[field];
		}
	}

	// Keep firstName/firstname and lastName/lastname in sync
	if (body.firstname !== undefined && body.firstName === undefined) {
		(user as any).firstName = body.firstname;
	} else if (body.firstName !== undefined && body.firstname === undefined) {
		(user as any).firstname = body.firstName;
	}
	if (body.lastname !== undefined && body.lastName === undefined) {
		(user as any).lastName = body.lastname;
	} else if (body.lastName !== undefined && body.lastname === undefined) {
		(user as any).lastname = body.lastName;
	}

	if (Array.isArray(body.roleIds)) {
		const companyRoleIds = db.roles
			.filter((r) => r.companyId === profile.companyId)
			.map((r) => String(r.id));
		user.roleIds = body.roleIds
			.map(String)
			.filter((rid: string) => companyRoleIds.includes(rid));
	}
	if (body.active !== undefined) {
		user.active = Boolean(body.active);
		(user as any).status = user.active ? "Active" : "Inactive";
	}
	return ok(user);
}

export async function PATCH(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
	return updateUserHandler(request, context);
}

export async function PUT(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
	return updateUserHandler(request, context);
}
