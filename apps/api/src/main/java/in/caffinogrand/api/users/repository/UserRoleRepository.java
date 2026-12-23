package in.caffinogrand.api.users.repository;

import in.caffinogrand.api.users.domain.UserRole;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface UserRoleRepository extends JpaRepository<UserRole, UUID> {

    List<UserRole> findByUserId(UUID userId);

    @Query("select r.code from UserRole ur join ur.role r where ur.user.id = :userId order by r.code")
    List<String> findRoleCodes(@Param("userId") UUID userId);

    /** Active staff accounts holding the OWNER role: there must always be at least one. */
    @Query("""
            select count(distinct ur.user.id) from UserRole ur, in.caffinogrand.api.staff.domain.Staff s
             where s.user = ur.user and ur.role.code = 'OWNER' and s.active = true
               and ur.user.status = in.caffinogrand.api.users.domain.UserStatus.ACTIVE""")
    long countActiveOwners();
}
